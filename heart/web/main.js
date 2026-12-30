// Bridge only: loads the WASM, forwards input and time, uploads buffers and draws.
/* global WASM, SHADERS */
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
const MAX_DPR = 1.5;
const MAX_PIXELS = 2560 * 1440;
const SHADOW_SIZE = small ? 1024 : 2048;
const BLOOM_LEVELS = 5;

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

  const sizeBuffer = alloc(10);
  wasm.heart_sizes(+small, ...sizeBuffer);
  const [stride, maxVerts, maxIndices, cells, droplets, particleFloats, fieldFloats, uniforms, cellVerts, cellIndices] = u32(sizeBuffer);

  const verts = alloc(maxVerts * stride);
  const indices = alloc(maxIndices);
  const counts = alloc(3);
  wasm.heart_mesh(+small, ...verts, ...indices, ...counts);
  const [vertexCount, indexCount, overflow] = u32(counts);
  if (overflow) throw new Error('mesh buffers are too small');

  const redVerts = alloc(cellVerts * 6);
  const redIndices = alloc(cellIndices);
  wasm.heart_red_cell(...redVerts, ...redIndices);
  const field = alloc(fieldFloats);
  wasm.heart_field(...field);

  const total = cells + droplets;
  const buffers = {
    state: alloc(12), input: alloc(9), particles: alloc(total * particleFloats),
    instances: alloc(total * 8), uniforms: alloc(uniforms * 4),
  };
  return {
    stride, cells, droplets, indexCount,
    mesh: { verts: f32(verts).slice(0, vertexCount * stride), indices: u32(indices).slice(0, indexCount) },
    red: { verts: f32(redVerts).slice(), indices: u32(redIndices).slice() },
    frame(input) {
      f32(buffers.input).set(input);
      wasm.heart_frame(...buffers.state, ...buffers.input, ...field, ...buffers.particles, ...buffers.instances, ...buffers.uniforms, cells);
      return { instances: f32(buffers.instances), uniforms: f32(buffers.uniforms) };
    },
  };
}

function createRenderer(gl, scene) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float render targets are not available');
  const source = (name) => SHADERS[name].replace(/\/\/#include (\w+)/g, (_, part) => SHADERS[`${part}.glsl`]);
  const compile = (type, name) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source(name)}`);
    gl.compileShader(shader);
    return shader;
  };
  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, vertex), fragment ? compile(gl.FRAGMENT_SHADER, fragment) : null];
    if (!fragment) {
      const empty = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(empty, '#version 300 es\nprecision highp float;\nvoid main() {}');
      gl.compileShader(empty);
      shaders[1] = empty;
    }
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${vertex}/${fragment}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
    }
    const locations = Object.fromEntries(['u', 'u_scene', 'u_bloom', 'u_shadow', 'u_threshold'].map((n) => [n, gl.getUniformLocation(p, n)]));
    return { p, ...locations };
  };
  const programs = {
    shadow: program('shadow.vert'),
    heart: program('heart.vert', 'heart.frag'),
    cell: program('cell.vert', 'cell.frag'),
    drop: program('drop.vert', 'drop.frag'),
    background: program('screen.vert', 'background.frag'),
    focus: program('screen.vert', 'focus.frag'),
    smooth: program('screen.vert', 'smooth.frag'),
    down: program('screen.vert', 'down.frag'),
    up: program('screen.vert', 'up.frag'),
    final: program('screen.vert', 'final.frag'),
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

  const heartArray = gl.createVertexArray();
  gl.bindVertexArray(heartArray);
  buffer(gl.ARRAY_BUFFER, scene.mesh.verts);
  [[3, 0], [3, 3], [4, 6], [4, 10], [4, 14], [2, 18]].forEach(([size, offset], i) => attribute(i, size, scene.stride, offset));
  buffer(gl.ELEMENT_ARRAY_BUFFER, scene.mesh.indices);

  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, (scene.cells + scene.droplets) * 32, gl.DYNAMIC_DRAW);

  const cellArray = gl.createVertexArray();
  gl.bindVertexArray(cellArray);
  buffer(gl.ARRAY_BUFFER, scene.red.verts);
  attribute(0, 3, 6, 0);
  attribute(1, 3, 6, 3);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  attribute(2, 4, 8, 0, 1);
  attribute(3, 4, 8, 4, 1);
  buffer(gl.ELEMENT_ARRAY_BUFFER, scene.red.indices);

  const dropArray = gl.createVertexArray();
  gl.bindVertexArray(dropArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  attribute(2, 4, 8, scene.cells * 8, 1);
  const emptyArray = gl.createVertexArray();

  const texture = (width, height, format, filter) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const target = (width, height) => {
    const color = texture(width, height, gl.RGBA16F, gl.LINEAR);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    return { frame, color, width, height };
  };

  const shadowMap = texture(SHADOW_SIZE, SHADOW_SIZE, gl.DEPTH_COMPONENT24, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const shadowFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);

  let targets = null;
  function resize(width, height) {
    if (targets) {
      for (const t of [targets.resolved, targets.gathered, targets.focused, ...targets.bloom]) {
        gl.deleteTexture(t.color);
        gl.deleteFramebuffer(t.frame);
      }
      targets.renderbuffers.forEach((r) => gl.deleteRenderbuffer(r));
      gl.deleteFramebuffer(targets.multisample);
    }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const multisample = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, multisample);
    const renderbuffers = [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, point]) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, r);
      return r;
    });
    const bloom = [];
    for (let i = 1; i <= BLOOM_LEVELS; i++) bloom.push(target(Math.max(width >> i, 1), Math.max(height >> i, 1)));
    targets = { width, height, multisample, renderbuffers, resolved: target(width, height), gathered: target(width, height), focused: target(width, height), bloom };
  }

  let block = null;
  function use(pass, textures = []) {
    gl.useProgram(pass.p);
    if (pass.u) gl.uniform4fv(pass.u, block);
    textures.forEach(([location, t], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(location, unit);
    });
  }
  const into = (frame, width, height) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, width, height);
  };
  const fullscreen = () => {
    gl.bindVertexArray(emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  function draw(frame) {
    const { width, height, multisample, resolved, gathered, focused, bloom } = targets;
    block = frame.uniforms;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.instances);

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    into(shadowFrame, SHADOW_SIZE, SHADOW_SIZE);
    // The shadow map must not stay bound for sampling while it is written.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(programs.shadow);
    gl.bindVertexArray(heartArray);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);

    into(multisample, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    use(programs.background);
    fullscreen();
    gl.enable(gl.DEPTH_TEST);
    use(programs.heart, [[programs.heart.u_shadow, shadowMap]]);
    gl.bindVertexArray(heartArray);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);
    use(programs.cell);
    gl.bindVertexArray(cellArray);
    gl.drawElementsInstanced(gl.TRIANGLES, scene.red.indices.length, gl.UNSIGNED_INT, 0, scene.cells);
    gl.disable(gl.CULL_FACE);
    use(programs.drop);
    gl.bindVertexArray(dropArray);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.droplets);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multisample);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolved.frame);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    into(gathered.frame, width, height);
    use(programs.focus, [[programs.focus.u_scene, resolved.color]]);
    fullscreen();
    into(focused.frame, width, height);
    use(programs.smooth, [[programs.smooth.u_scene, gathered.color]]);
    fullscreen();

    let from = focused;
    bloom.forEach((level, i) => {
      into(level.frame, level.width, level.height);
      use(programs.down, [[programs.down.u_scene, from.color]]);
      gl.uniform1f(programs.down.u_threshold, i === 0 ? 0.75 : 0);
      fullscreen();
      from = level;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = bloom.length - 2; i >= 0; i--) {
      into(bloom[i].frame, bloom[i].width, bloom[i].height);
      use(programs.up, [[programs.up.u_scene, bloom[i + 1].color]]);
      fullscreen();
    }
    gl.disable(gl.BLEND);

    into(null, width, height);
    use(programs.final, [[programs.final.u_scene, focused.color], [programs.final.u_bloom, bloom[0].color]]);
    fullscreen();
  }
  return { resize, draw, size: () => targets && [targets.width, targets.height] };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir o coração em 3D.');

  const scene = loadScene();
  let renderer = createRenderer(gl, scene);
  let lost = false;
  let last = null;

  const frozen = Math.max(number('t', -1), -1);
  const yaw = (number('yaw', 0) * Math.PI) / 180;
  const drag = { x: 0, y: 0, zoom: 1 };
  const pointers = new Map();
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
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
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    drag.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0012);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const moves = { ArrowLeft: [-0.04, 0, 1], ArrowRight: [0.04, 0, 1], ArrowUp: [0, -0.04, 1], ArrowDown: [0, 0.04, 1], '+': [0, 0, 0.92], '=': [0, 0, 0.92], '-': [0, 0, 1.08] };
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
    const size = renderer.size();
    if (!size || size[0] !== width || size[1] !== height) {
      canvas.width = width;
      canvas.height = height;
      renderer.resize(width, height);
    }
    const frame = scene.frame([drag.x, drag.y, drag.zoom, pointers.size > 0 ? 1 : 0, width / height, frozen, reduced.matches ? 1 : 0, yaw, dt]);
    drag.x = 0;
    drag.y = 0;
    drag.zoom = 1;
    renderer.draw(frame);
  }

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
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível iniciar a cena 3D neste navegador.');
  }
}, 0));
