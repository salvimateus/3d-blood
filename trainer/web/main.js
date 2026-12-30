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
// In the order of the exercises of exercise.blood.
const EXERCISES = ['curl', 'press', 'raise', 'squat'];
const NAMES = ['Rosca direta alternada', 'Desenvolvimento de ombros', 'Elevação lateral', 'Agachamento com halteres'];
const STRAND_VERTICES = 16;
const LOCKS_SIZE = small ? 512 : 1024;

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

  const sizes = alloc(11);
  wasm.trainer_sizes(+small, ...sizes);
  const [stride, maxVerts, maxIndices, stateCount, inputCount, uniformCount, bones, strandFloats, maxStrands, guideCount, guidePoints] = u32(sizes);
  const verts = alloc(maxVerts * stride);
  const indices = alloc(maxIndices);
  const counts = alloc(4);
  const guides = alloc(guideCount * guidePoints * 4);
  const strands = alloc(maxStrands * strandFloats);
  wasm.trainer_build(+small, ...verts, ...indices, ...counts, ...guides, ...strands);
  const [vertexCount, indexCount, overflow, strandCount] = u32(counts);
  if (overflow) throw new Error(`mesh buffers are too small: ${vertexCount} vertices, ${indexCount} indices`);
  const state = alloc(stateCount);
  const input = alloc(inputCount);
  const uniforms = alloc(uniformCount);
  const pose = alloc(bones * 8);
  const hair = alloc(guideCount * guidePoints * 4);
  const memory = alloc(guideCount * guidePoints * 6);
  return {
    stride, vertexCount, indexCount, strandCount, guideCount, guidePoints, strandFloats,
    strands: f32(strands).slice(0, strandCount * strandFloats),
    verts: f32(verts).slice(0, vertexCount * stride),
    indices: u32(indices).slice(0, indexCount),
    frame(values) {
      f32(input).set(values);
      wasm.trainer_frame(...state, ...input, ...uniforms, ...pose, ...guides, ...hair, ...memory);
      return { uniforms: f32(uniforms), bones: f32(pose), hair: f32(hair) };
    },
  };
}

function createRenderer(gl, scene) {
  const source = (name) => SHADERS[name].replace(/\/\/#include (\w+)/g, (_, part) => source(`${part}.glsl`));
  const compile = (type, name) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source(name)}`);
    gl.compileShader(shader);
    return shader;
  };
  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${vertex}/${fragment}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
    }
    gl.useProgram(p);
    gl.uniform1i(gl.getUniformLocation(p, 'u_shadow'), 0);
    gl.uniform1i(gl.getUniformLocation(p, 'u_guides'), 1);
    gl.uniform1i(gl.getUniformLocation(p, 'u_locks'), 2);
    return { p, u: gl.getUniformLocation(p, 'u'), bones: gl.getUniformLocation(p, 'u_bones'), pixel: gl.getUniformLocation(p, 'u_pixel'), shadowing: gl.getUniformLocation(p, 'u_shadowing') };
  };
  const programs = {
    background: program('screen.vert', 'background.frag'),
    floor: program('floor.vert', 'floor.frag'),
    body: program('body.vert', 'body.frag'),
    shadow: program('shadow.vert', 'shadow.frag'),
    hair: program('hair.vert', 'hair.frag'),
  };

  const empty = gl.createVertexArray();
  const mesh = gl.createVertexArray();
  gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, scene.verts, gl.STATIC_DRAW);
  [[3, 0], [3, 3], [3, 6], [4, 9], [4, 13], [4, 17]].forEach(([size, offset], location) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, scene.stride * 4, offset * 4);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const hair = gl.createVertexArray();
  gl.bindVertexArray(hair);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, scene.strands, gl.STATIC_DRAW);
  for (let location = 0; location < 4; location++) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, scene.strandFloats * 4, location * 16);
    gl.vertexAttribDivisor(location, 1);
  }
  gl.bindVertexArray(null);
  const guideTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, guideTexture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, scene.guidePoints, scene.guideCount);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  const shadowMap = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
  ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  const shadowTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // A second map, close around the head, holds only the hair.
  const locks = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, locks);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, LOCKS_SIZE, LOCKS_SIZE);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
  ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  const locksTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, locksTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, locks, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.activeTexture(gl.TEXTURE0);

  const use = (pass, frame) => {
    gl.useProgram(pass.p);
    if (pass.u) gl.uniform4fv(pass.u, frame.uniforms);
    if (pass.bones) gl.uniform4fv(pass.bones, frame.bones);
  };

  function draw(frame) {
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, scene.guidePoints, scene.guideCount, gl.RGBA, gl.FLOAT, frame.hair);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    // The map is unbound while it is the render target.
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(programs.shadow, frame);
    gl.bindVertexArray(mesh);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, locksTarget);
    gl.viewport(0, 0, LOCKS_SIZE, LOCKS_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (frame.uniforms[51] < 0.5) {
      use(programs.hair, frame);
      gl.uniform1f(programs.hair.shadowing, 1);
      gl.bindVertexArray(hair);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, STRAND_VERTICES, scene.strandCount);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, locks);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    use(programs.background, frame);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    use(programs.body, frame);
    gl.bindVertexArray(mesh);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);
    use(programs.floor, frame);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Strands last, with their coverage turned into samples.
    if (frame.uniforms[51] > 0.5) return;
    use(programs.hair, frame);
    gl.uniform1f(programs.hair.pixel, (2 * Math.tan(0.25)) / canvas.height);
    gl.uniform1f(programs.hair.shadowing, 0);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, false);
    gl.bindVertexArray(hair);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, STRAND_VERTICES, scene.strandCount);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
  }
  return { draw };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir o personal trainer em 3D.');

  const began = performance.now();
  const scene = loadScene();
  const built = performance.now() - began;
  let renderer = createRenderer(gl, scene);
  let lost = false;
  let last = null;

  const frozen = Math.max(number('t', -1), -1);
  const yaw = (number('yaw', 0) * Math.PI) / 180;
  const forced = EXERCISES.indexOf(query.get('ex')) + 1;
  const phase = number('p', 0);
  const blink = +query.has('blink') + 2 * +query.has('clay');
  const label = document.querySelector('.exercise');
  let shown = -1;
  const zoom = number('zoom', 1);
  const focus = number('focus', -1);
  const drag = { x: 0, y: 0, zoom: 1, click: false, select: 0 };
  const pointers = new Map();
  let press = null;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    press = pointers.size === 1 ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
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
      drag.x -= (dx / canvas.clientHeight) * 4;
      drag.y += (dy / canvas.clientHeight) * 2.2;
    } else if (pointers.size === 2) {
      drag.zoom *= before / Math.max(spread(), 1);
    }
  });
  const release = (e) => {
    // A short press that did not travel is a click or a tap.
    if (e.type === 'pointerup' && press && e.timeStamp - press.time < 350 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) drag.click = true;
    press = null;
    pointers.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      drag.click = true;
    }
  });
  addEventListener('keydown', (e) => {
    if (e.key >= '1' && e.key <= String(EXERCISES.length)) drag.select = Number(e.key);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    drag.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0012);
  }, { passive: false });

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
    const frame = scene.frame([dt, drag.x, drag.y, drag.zoom, +(pointers.size > 0), +drag.click, width / height, +reduced.matches, frozen, yaw, forced, zoom, focus, phase, drag.select, blink]);
    drag.x = 0;
    drag.y = 0;
    drag.zoom = 1;
    drag.click = false;
    drag.select = 0;
    renderer.draw(frame);
    const exercise = frame.uniforms[47];
    if (exercise !== shown) {
      shown = exercise;
      label.textContent = NAMES[exercise];
    }
    if (!status.hidden) status.hidden = true;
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
    requestAnimationFrame(tick);
  });
  window.trainer = { vertices: scene.vertexCount, triangles: scene.indexCount / 3, strands: scene.strandCount, buildMs: Math.round(built) };
  requestAnimationFrame(tick);
}

// Let the loading message paint before the geometry is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível abrir a cena 3D neste navegador.');
  }
}, 0));
