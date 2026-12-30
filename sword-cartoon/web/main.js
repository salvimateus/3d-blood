// Bridge only: loads the WASM, forwards input and time, uploads buffers and draws.
/* global WASM, SHADERS */
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
const MAX_DPR = small ? 2 : 1.75;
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

  const sizeBuffer = alloc(8);
  wasm.sword_sizes(...sizeBuffer);
  const [stride, maxVerts, maxIndices, stateFloats, inputFloats, uniformCount, maxSprites, spriteFloats] = u32(sizeBuffer);
  const verts = alloc(maxVerts * stride);
  const indices = alloc(maxIndices);
  const counts = alloc(4);
  wasm.sword_mesh(...verts, ...indices, ...counts);
  const [vertexCount, swordIndices, indexCount, overflow] = u32(counts);
  if (overflow) throw new Error('mesh buffers are too small');
  const buffers = { state: alloc(stateFloats), input: alloc(inputFloats), uniforms: alloc(uniformCount * 4), sprites: alloc(maxSprites * spriteFloats) };
  return {
    stride, swordIndices, indexCount, vertexCount, maxSprites, spriteFloats,
    verts: f32(verts).slice(0, vertexCount * stride),
    indices: u32(indices).slice(0, indexCount),
    frame(input) {
      f32(buffers.input).set(input);
      const sprites = wasm.sword_frame(...buffers.state, ...buffers.input, ...buffers.uniforms, ...buffers.sprites);
      return { uniforms: f32(buffers.uniforms), sprites: f32(buffers.sprites), spriteCount: sprites };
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
    return { p, u: gl.getUniformLocation(p, 'u'), moving: gl.getUniformLocation(p, 'u_moving') };
  };
  const programs = {
    background: program('screen.vert', 'background.frag'),
    shadow: program('shadow.vert', 'shadow.frag'),
    model: program('model.vert', 'model.frag'),
    ground: program('model.vert', 'ground.frag'),
    sprite: program('sprite.vert', 'sprite.frag'),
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
  const array = (setup) => {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    setup();
    gl.bindVertexArray(null);
    return a;
  };

  const empty = array(() => {});
  const mesh = array(() => {
    buffer(gl.ARRAY_BUFFER, scene.verts);
    attribute(0, 3, scene.stride, 0);
    attribute(1, 3, scene.stride, 3);
    attribute(2, 3, scene.stride, 6);
    attribute(3, 4, scene.stride, 9);
    buffer(gl.ELEMENT_ARRAY_BUFFER, scene.indices);
  });
  let spriteBuffer;
  const sprites = array(() => {
    spriteBuffer = buffer(gl.ARRAY_BUFFER, scene.maxSprites * scene.spriteFloats * 4, gl.DYNAMIC_DRAW);
    attribute(0, 4, scene.spriteFloats, 0, 1);
    attribute(1, 4, scene.spriteFloats, 4, 1);
  });

  const shadowMap = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const shadowTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let block = null;
  const use = (pass) => {
    gl.useProgram(pass.p);
    if (pass.u) gl.uniform4fv(pass.u, block);
  };
  // The ground is the last quad of the mesh.
  const solid = scene.indexCount - 6;
  const drawModel = (pass) => {
    gl.uniform1f(pass.moving, 1);
    gl.drawElements(gl.TRIANGLES, scene.swordIndices, gl.UNSIGNED_INT, 0);
    gl.uniform1f(pass.moving, 0);
    gl.drawElements(gl.TRIANGLES, solid - scene.swordIndices, gl.UNSIGNED_INT, scene.swordIndices * 4);
  };

  function draw(frame) {
    block = frame.uniforms;
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.sprites);

    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(programs.shadow);
    gl.bindVertexArray(mesh);
    drawModel(programs.shadow);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    use(programs.background);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(mesh);
    use(programs.model);
    drawModel(programs.model);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    use(programs.ground);
    gl.uniform1f(programs.ground.moving, 0);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, solid * 4);
    use(programs.sprite);
    gl.bindVertexArray(sprites);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.spriteCount);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
  return { draw };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para ver a espada em 3D.');

  const scene = loadScene();
  let renderer = createRenderer(gl, scene);
  let lost = false;
  let request = 0;
  let last = null;

  const frozen = Math.max(number('t', -1), -1);
  const hasYaw = query.has('yaw');
  const yaw = number('yaw', 0) * Math.PI / 180;
  const wobble = number('wobble', -1);
  const input = { dragX: 0, dragY: 0, zoom: 1, click: false };
  const pointers = new Map();
  let press = null;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    press = pointers.size === 1 ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = pointers.get(e.pointerId);
    if (!from) return;
    const to = { x: e.clientX, y: e.clientY };
    if (pointers.size === 1) {
      input.dragX += (to.x - from.x) / canvas.clientHeight;
      input.dragY += (to.y - from.y) / canvas.clientHeight;
    } else {
      const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(from.x - other.x, from.y - other.y);
      const after = Math.hypot(to.x - other.x, to.y - other.y);
      if (before > 0 && after > 0) input.zoom *= before / after;
    }
    pointers.set(e.pointerId, to);
  });
  const release = (e) => {
    pointers.delete(e.pointerId);
    // A short press that did not travel is a click or a tap.
    if (e.type === 'pointerup' && press && e.timeStamp - press.time < 350 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) input.click = true;
    press = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') input.click = true;
    else if (e.key === 'ArrowLeft') input.dragX -= 0.06;
    else if (e.key === 'ArrowRight') input.dragX += 0.06;
    else if (e.key === 'ArrowUp') input.dragY -= 0.05;
    else if (e.key === 'ArrowDown') input.dragY += 0.05;
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    input.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0011);
  }, { passive: false });

  function tick(now) {
    if (lost) return;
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
    const dragging = pointers.size > 0 || input.dragX !== 0 || input.dragY !== 0;
    const frame = scene.frame([dt, input.dragX, input.dragY, input.zoom, +dragging, +input.click, width / height, +reduced.matches, frozen, yaw, +hasYaw, wobble]);
    Object.assign(input, { dragX: 0, dragY: 0, zoom: 1, click: false });
    renderer.draw(frame);
    if (!status.hidden) status.hidden = true;
  }

  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(request);
    last = null;
    if (!document.hidden) request = requestAnimationFrame(tick);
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
    cancelAnimationFrame(request);
    request = requestAnimationFrame(tick);
  });
  window.sword = { vertices: scene.vertexCount, triangles: scene.indexCount / 3 };
  request = requestAnimationFrame(tick);
}

// Let the loading message paint before the geometry is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível abrir a espada neste navegador.');
  }
}, 0));
