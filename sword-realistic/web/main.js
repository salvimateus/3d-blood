// Bridge only: loads the WASM, forwards input and time, uploads buffers and draws.
/* global WASM, SHADERS */
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
const MAX_DPR = 2;
const MAX_PIXELS = 2560 * 1440;
const SHADOW_SIZE = small ? 1024 : 2048;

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

  const sizes = alloc(4);
  wasm.sword_sizes(...sizes);
  const [stride, maxVerts, maxIndices, uniforms] = u32(sizes);
  const verts = alloc(maxVerts * stride);
  const indices = alloc(maxIndices);
  const counts = alloc(4);
  wasm.sword_mesh(...verts, ...indices, ...counts);
  const [vertexCount, indexCount, swordCount, overflow] = u32(counts);
  if (overflow) throw new Error('mesh buffers are too small');

  const state = alloc(12);
  const input = alloc(12);
  const block = alloc(uniforms * 4);
  return {
    stride, indexCount, swordCount,
    verts: f32(verts).slice(0, vertexCount * stride),
    indices: u32(indices).slice(0, indexCount),
    frame(values) {
      f32(input).set(values);
      wasm.sword_frame(...state, ...input, ...block);
      return f32(block);
    },
  };
}

function createRenderer(gl, scene) {
  const source = (name) => SHADERS[name].replace(/\/\/#include (\w+)/g, (_, part) => SHADERS[`${part}.glsl`]);
  const compile = (type, text) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${text}`);
    gl.compileShader(shader);
    return shader;
  };
  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, source(vertex)), compile(gl.FRAGMENT_SHADER, fragment ? source(fragment) : 'void main() {}')];
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${vertex}/${fragment}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
    }
    return { p, u: gl.getUniformLocation(p, 'u'), shadow: gl.getUniformLocation(p, 'u_shadow') };
  };
  const programs = {
    shadow: program('shadow.vert'),
    surface: program('surface.vert', 'surface.frag'),
    background: program('screen.vert', 'background.frag'),
  };

  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, scene.verts, gl.STATIC_DRAW);
  [[3, 0], [3, 3], [3, 6], [4, 9], [1, 13]].forEach(([size, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, scene.stride * 4, offset * 4);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.indices, gl.STATIC_DRAW);
  const emptyArray = gl.createVertexArray();

  const shadowMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
  ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  const shadowFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);

  function draw(block) {
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    // The shadow map must not stay bound for sampling while it is written.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(programs.shadow.p);
    gl.uniform4fv(programs.shadow.u, block);
    gl.bindVertexArray(array);
    gl.drawElements(gl.TRIANGLES, scene.swordCount, gl.UNSIGNED_INT, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(programs.background.p);
    gl.uniform4fv(programs.background.u, block);
    gl.bindVertexArray(emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(programs.surface.p);
    gl.uniform4fv(programs.surface.u, block);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.uniform1i(programs.surface.shadow, 0);
    gl.bindVertexArray(array);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);
  }
  return { draw };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir a espada em 3D.');

  const scene = loadScene();
  let renderer = createRenderer(gl, scene);

  const frozen = Math.max(number('t', -1), -1);
  const yaw = (number('yaw', 0) * Math.PI) / 180;
  const startZoom = number('zoom', 0);
  const startHeight = number('y', 0);
  const drag = { x: 0, y: 0, zoom: 1, anchor: 0 };
  const pointers = new Map();
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // Height of a screen point, from -1 at the bottom to 1 at the top.
  const anchorAt = (clientY) => 1 - (2 * clientY) / Math.max(canvas.clientHeight, 1);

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
      const [a, b] = [...pointers.values()];
      drag.anchor = anchorAt((a.y + b.y) / 2);
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    drag.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0012);
    drag.anchor = anchorAt(e.clientY);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const moves = { ArrowLeft: [-0.04, 0, 1], ArrowRight: [0.04, 0, 1], ArrowUp: [0, -0.04, 1], ArrowDown: [0, 0.04, 1], '+': [0, 0, 0.9], '=': [0, 0, 0.9], '-': [0, 0, 1.11] };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    drag.x += move[0];
    drag.y += move[1];
    drag.zoom *= move[2];
    drag.anchor = 0;
  });

  let lost = false;
  let last = null;
  let request = 0;
  function tick(now) {
    request = requestAnimationFrame(tick);
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    const ratio = Math.min(devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / Math.max(canvas.clientWidth * canvas.clientHeight, 1)));
    const width = Math.max(Math.round(canvas.clientWidth * ratio), 1);
    const height = Math.max(Math.round(canvas.clientHeight * ratio), 1);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const block = scene.frame([drag.x, drag.y, drag.zoom, pointers.size > 0 ? 1 : 0, width / height, frozen, reduced.matches ? 1 : 0, yaw, dt, drag.anchor, startZoom, startHeight]);
    drag.x = 0;
    drag.y = 0;
    drag.zoom = 1;
    renderer.draw(block);
  }
  const run = () => {
    cancelAnimationFrame(request);
    last = null;
    if (!lost && !document.hidden) request = requestAnimationFrame(tick);
  };

  document.addEventListener('visibilitychange', run);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    cancelAnimationFrame(request);
    fail('O contexto gráfico foi perdido. Aguardando o navegador restaurar…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(gl, scene);
    lost = false;
    status.hidden = true;
    run();
  });
  status.hidden = true;
  run();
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
