// Bridge only: loads the WASM, forwards input and time, uploads buffers and draws.
/* global WASM, SHADERS */
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
const MAX_DPR = small ? 2 : 1.5;
const MAX_PIXELS = 2560 * 1440;
const SHADOW_SIZE = small ? 1024 : 2048;
const STATE_FLOATS = 16;
const INPUT_FLOATS = 11;
const COUNTS = 6;
const viewer = query.get('viewer') === '1';

function fail(message) {
  status.textContent = message;
  status.hidden = false;
}

function loadScene() {
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
    return [pointer, length];
  };
  // Views are made on demand: memory growth detaches the older ones.
  const f32 = ([p, n]) => new Float32Array(wasm.memory.buffer, p, n);
  const u32 = ([p, n]) => new Uint32Array(wasm.memory.buffer, p, n);

  const sizes = alloc(9);
  wasm.popcorn_sizes(...sizes);
  const [stride, maxVerts, maxIndices, kernelVerts, kernelIndices, instanceFloats, hoseVerts, hoseIndices, uniforms] = u32(sizes);
  const counts = alloc(COUNTS);

  const verts = alloc(maxVerts * stride);
  const indices = alloc(maxIndices);
  wasm.popcorn_build(...verts, ...indices, ...counts);
  const [opaque, total, vertexCount, pipeCount, overflow, heroCount] = u32(counts);
  if (overflow || pipeCount !== hoseIndices) throw new Error('mesh buffers do not fit');
  const mesh = { verts: f32(verts).slice(0, vertexCount * stride), indices: u32(indices).slice(0, total + pipeCount) };

  const kVerts = alloc(kernelVerts * stride);
  const kIndices = alloc(kernelIndices);
  wasm.popcorn_kernel(...kVerts, ...kIndices, ...counts);
  const [kCount, kVertexCount, kOverflow] = u32(counts);
  if (kOverflow) throw new Error('kernel buffers do not fit');
  const kernel = { verts: f32(kVerts).slice(0, kVertexCount * stride), indices: u32(kIndices).slice(0, kCount) };

  const buffers = {
    state: alloc(STATE_FLOATS), input: alloc(INPUT_FLOATS), uniforms: alloc(uniforms * 4),
    instances: alloc(instanceFloats), hose: alloc(hoseVerts * stride),
  };
  return {
    wasm, alloc, f32, u32, heroCount,
    stride, opaque, total, hoseIndices, mesh, kernel, instanceFloats, hoseFloats: hoseVerts * stride,
    frame(input) {
      f32(buffers.input).set(input);
      wasm.popcorn_frame(...buffers.state, ...buffers.input, ...buffers.uniforms, ...buffers.instances, ...buffers.hose, ...counts);
      return { uniforms: f32(buffers.uniforms), instances: f32(buffers.instances), hose: f32(buffers.hose), kernels: u32(counts)[0] };
    },
  };
}

function createProgram(gl, vertex, fragment) {
  const source = (name) => SHADERS[name].replace(/\/\/#include (\w+)/g, (_, part) => SHADERS[`${part}.glsl`]);
  const compile = (type, name) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source(name)}`);
    gl.compileShader(shader);
    return shader;
  };
  const p = gl.createProgram();
  const shaders = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
  for (const s of shaders) gl.attachShader(p, s);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`${vertex}/${fragment}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
  }
  const locations = Object.fromEntries(['u', 'u_depth', 'u_shadow'].map((n) => [n, gl.getUniformLocation(p, n)]));
  return { p, ...locations };
}

function createRenderer(gl, scene) {
  const program = (vertex, fragment) => createProgram(gl, vertex, fragment);
  const programs = {
    solid: program('skin.vert', 'solid.frag'),
    kernel: program('kernel.vert', 'solid.frag'),
    glass: program('skin.vert', 'glass.frag'),
    background: program('screen.vert', 'background.frag'),
    flash: program('flash.vert', 'flash.frag'),
  };

  const buffer = (target, data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const attribute = (location, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };
  const skinned = () => [[3, 0], [3, 3], [3, 6], [3, 9], [4, 12]].forEach(([size, offset], i) => attribute(i, size, scene.stride, offset));

  const bodyArray = gl.createVertexArray();
  gl.bindVertexArray(bodyArray);
  buffer(gl.ARRAY_BUFFER, scene.mesh.verts);
  skinned();
  buffer(gl.ELEMENT_ARRAY_BUFFER, scene.mesh.indices);

  const hoseArray = gl.createVertexArray();
  gl.bindVertexArray(hoseArray);
  const hose = buffer(gl.ARRAY_BUFFER, scene.hoseFloats * 4, gl.DYNAMIC_DRAW);
  skinned();
  buffer(gl.ELEMENT_ARRAY_BUFFER, scene.mesh.indices.subarray(scene.total));

  const kernelArray = gl.createVertexArray();
  gl.bindVertexArray(kernelArray);
  buffer(gl.ARRAY_BUFFER, scene.kernel.verts);
  [[3, 0], [3, 3], [3, 6], [3, 9]].forEach(([size, offset], i) => attribute(i, size, scene.stride, offset));
  const instances = buffer(gl.ARRAY_BUFFER, scene.instanceFloats * 4, gl.DYNAMIC_DRAW);
  attribute(5, 4, 8, 0, 1);
  attribute(6, 4, 8, 4, 1);
  buffer(gl.ELEMENT_ARRAY_BUFFER, scene.kernel.indices);
  const emptyArray = gl.createVertexArray();

  const shadowMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const shadowFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);

  let block = null;
  function use(pass, depth = false) {
    gl.useProgram(pass.p);
    if (pass.u) gl.uniform4fv(pass.u, block);
    if (pass.u_depth) gl.uniform1i(pass.u_depth, depth);
    if (pass.u_shadow) gl.uniform1i(pass.u_shadow, 0);
  }

  function solids(frame, depth) {
    use(programs.solid, depth);
    gl.bindVertexArray(bodyArray);
    gl.drawElements(gl.TRIANGLES, scene.opaque, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(hoseArray);
    gl.drawElements(gl.TRIANGLES, scene.hoseIndices, gl.UNSIGNED_INT, 0);
    use(programs.kernel, depth);
    gl.bindVertexArray(kernelArray);
    gl.drawElementsInstanced(gl.TRIANGLES, scene.kernel.indices.length, gl.UNSIGNED_INT, 0, frame.kernels);
  }

  function draw(frame) {
    block = frame.uniforms;
    gl.bindBuffer(gl.ARRAY_BUFFER, hose);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.hose);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.instances);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    // The shadow map must not stay bound for sampling while it is written.
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    solids(frame, true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    solids(frame, false);
    // Drawn after the solids, so that it only fills the pixels they left open.
    use(programs.background);
    gl.bindVertexArray(emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.CULL_FACE);
    use(programs.glass);
    gl.bindVertexArray(bodyArray);
    gl.drawElements(gl.TRIANGLES, scene.total - scene.opaque, gl.UNSIGNED_INT, scene.opaque * 4);
    gl.disable(gl.CULL_FACE);
    if (frame.uniforms[38] > 0) {
      use(programs.flash);
      gl.bindVertexArray(emptyArray);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.depthMask(true);
  }
  return { draw };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir o herói em 3D.');

  const scene = loadScene();
  let renderer = createRenderer(gl, scene);
  let lost = false;
  let last = null;

  const frozen = Math.max(number('t', -1), -1);
  const frozenAttack = Math.max(number('attack', -1), -1);
  const yaw = query.has('yaw') ? (number('yaw', 0) * Math.PI) / 180 : -1000;
  const drag = { x: 0, y: 0, zoom: 1, attack: 0 };
  const pointers = new Map();
  let tap = null;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tap = pointers.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 9) tap = null;
    const before = pointers.size === 2 ? spread() : 0;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) {
      drag.x += dx / canvas.clientHeight;
      drag.y += dy / canvas.clientHeight;
    } else if (pointers.size === 2) {
      drag.zoom *= before / Math.max(spread(), 1);
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (tap && e.timeStamp - tap.time < 450) drag.attack = 1;
    tap = null;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    drag.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0012);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const moves = { ArrowLeft: [-0.04, 0, 1], ArrowRight: [0.04, 0, 1], ArrowUp: [0, -0.04, 1], ArrowDown: [0, 0.04, 1], '+': [0, 0, 0.92], '=': [0, 0, 0.92], '-': [0, 0, 1.08] };
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      drag.attack = 1;
      return;
    }
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    drag.x += move[0];
    drag.y += move[1];
    drag.zoom *= move[2];
  });

  function tick(now) {
    if (lost) return;
    requestAnimationFrame(tick);
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    const ratio = Math.min(devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / Math.max(canvas.clientWidth * canvas.clientHeight, 1)));
    const width = Math.max(Math.round(canvas.clientWidth * ratio), 1);
    const height = Math.max(Math.round(canvas.clientHeight * ratio), 1);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const frame = scene.frame([drag.x, drag.y, drag.zoom, pointers.size > 0 ? 1 : 0, width / height, frozen, reduced.matches ? 1 : 0, yaw, dt, drag.attack, frozenAttack]);
    drag.x = 0;
    drag.y = 0;
    drag.zoom = 1;
    drag.attack = 0;
    renderer.draw(frame);
  }

  // Hidden tabs get no frames; the clock must not jump when they return.
  document.addEventListener('visibilitychange', () => {
    last = null;
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    fail('O contexto gráfico foi perdido. Aguardando o navegador restaurar…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(gl, scene);
    lost = false;
    last = null;
    status.hidden = true;
    requestAnimationFrame(tick);
  });
  status.hidden = true;
  requestAnimationFrame(tick);
}

// Let the loading message paint before the geometry is built.
if (viewer) requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível iniciar a cena 3D neste navegador.');
  }
}, 0));
