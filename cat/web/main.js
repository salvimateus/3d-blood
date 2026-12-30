// Bridge only: loads the WASM, forwards input and time, uploads buffers and draws.
/* global WASM, SHADERS, createSound */
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
const sound = createSound(document.querySelector('button'), document.querySelector('.hint'));
const MAX_DPR = small ? 2 : 1.5;
const MAX_PIXELS = 2560 * 1440;
// Forced poses in the order of the modes of behavior.blood.
const POSES = ['idle', 'follow', 'bat', 'pet', 'boop', 'sleep', 'yawn'];

function fail(message) {
  status.textContent = message;
  status.hidden = false;
}

function loadScene() {
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length, size = 4) => {
    const pointer = wasm.blood_alloc(length * size, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * size).fill(0);
    return [pointer, length];
  };
  // Views are made on demand: memory growth detaches the older ones.
  const f32 = ([p, n]) => new Float32Array(wasm.memory.buffer, p, n);
  const u32 = ([p, n]) => new Uint32Array(wasm.memory.buffer, p, n);

  const sizeBuffer = alloc(20);
  wasm.cat_sizes(+small, ...sizeBuffer);
  const [maxVerts, maxIndices, modelFloats, staticFloats, dynamicFloats, maxHairs, hairFloats, shells, eyeVerts, eyeIndices, cushionVerts, cushionIndices, whiskerVerts, particleCount, uniformCount, stateBytes, inputFloats, eventFloats] = u32(sizeBuffer);

  const counts = alloc(10);
  const model = alloc(maxVerts * modelFloats);
  const statics = alloc(Math.ceil(maxVerts / 512) * 512 * staticFloats);
  const indices = alloc(maxIndices);
  wasm.cat_coat(+small, ...model, ...statics, ...indices, ...counts);
  const eyes = alloc(eyeVerts * 6);
  const eyeList = alloc(eyeIndices);
  wasm.cat_eyes(...eyes, ...eyeList, ...counts);
  const cushion = alloc(cushionVerts * 6);
  const cushionList = alloc(cushionIndices);
  wasm.cat_cushion(...cushion, ...cushionList, ...counts);
  const [vertexCount, coatIndices, noseIndices, overflow] = u32(counts);
  if (overflow) throw new Error('mesh buffers are too small');
  const used = [model[0], vertexCount * modelFloats];
  const hairs = alloc(maxHairs * hairFloats);
  wasm.cat_hairs(...used, ...indices, ...hairs, ...counts);
  const [, , , , eyeCount, cushionCount, hairCount, eyeVertexCount, cushionVertexCount] = u32(counts);

  const rows = Math.ceil(vertexCount / 512);
  const buffers = {
    state: alloc(stateBytes, 1), zoom: alloc(4), input: alloc(inputFloats), dynamic: alloc(rows * 512 * dynamicFloats),
    whiskers: alloc(whiskerVerts * 5), particles: alloc(particleCount * 8), uniforms: alloc(uniformCount * 4), events: alloc(eventFloats),
  };
  return {
    rows, shells, coatIndices, noseIndices, eyeCount, cushionCount, hairCount, particleCount, whiskerVerts,
    statics: f32(statics).slice(0, rows * 512 * staticFloats),
    indices: u32(indices).slice(0, coatIndices + noseIndices),
    eyes: f32(eyes).slice(0, eyeVertexCount * 6),
    eyeList: u32(eyeList).slice(0, eyeCount),
    cushion: f32(cushion).slice(0, cushionVertexCount * 6),
    cushionList: u32(cushionList).slice(0, cushionCount),
    hairs: f32(hairs).slice(0, hairCount * hairFloats),
    frame(input) {
      f32(buffers.input).set(input);
      const [state] = buffers.state;
      wasm.cat_frame(state, ...buffers.zoom, ...buffers.input, ...used, ...buffers.dynamic, ...buffers.whiskers, ...buffers.particles, ...buffers.uniforms, ...buffers.events);
      return {
        dynamic: f32(buffers.dynamic), whiskers: f32(buffers.whiskers), particles: f32(buffers.particles),
        uniforms: f32(buffers.uniforms), events: f32(buffers.events),
      };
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
    gl.uniform1i(gl.getUniformLocation(p, 'u_dynamic'), 0);
    gl.uniform1i(gl.getUniformLocation(p, 'u_static'), 1);
    return { p, u: gl.getUniformLocation(p, 'u'), shells: gl.getUniformLocation(p, 'u_shells') };
  };
  const programs = {
    background: program('screen.vert', 'background.frag'),
    cushion: program('cushion.vert', 'cushion.frag'),
    coat: program('coat.vert', 'coat.frag'),
    nose: program('coat.vert', 'nose.frag'),
    eye: program('eye.vert', 'eye.frag'),
    hair: program('hair.vert', 'hair.frag'),
    whisker: program('whisker.vert', 'whisker.frag'),
    particle: program('particle.vert', 'particle.frag'),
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
  const texture = (width, height) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  };

  gl.activeTexture(gl.TEXTURE1);
  texture(1024, scene.rows);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, scene.rows, gl.RGBA, gl.FLOAT, scene.statics);
  gl.activeTexture(gl.TEXTURE0);
  texture(1536, scene.rows);

  const empty = array(() => {});
  const coat = array(() => buffer(gl.ELEMENT_ARRAY_BUFFER, scene.indices));
  const eyes = array(() => {
    buffer(gl.ARRAY_BUFFER, scene.eyes);
    attribute(0, 3, 6, 0);
    attribute(1, 3, 6, 3);
    buffer(gl.ELEMENT_ARRAY_BUFFER, scene.eyeList);
  });
  const cushion = array(() => {
    buffer(gl.ARRAY_BUFFER, scene.cushion);
    attribute(0, 3, 6, 0);
    attribute(1, 3, 6, 3);
    buffer(gl.ELEMENT_ARRAY_BUFFER, scene.cushionList);
  });
  const hairs = array(() => {
    buffer(gl.ARRAY_BUFFER, scene.hairs);
    attribute(0, 4, 8, 0, 1);
    attribute(1, 4, 8, 4, 1);
  });
  let whiskerBuffer;
  const whiskers = array(() => {
    whiskerBuffer = buffer(gl.ARRAY_BUFFER, scene.whiskerVerts * 20, gl.DYNAMIC_DRAW);
    attribute(0, 3, 5, 0);
    attribute(1, 2, 5, 3);
  });
  let particleBuffer;
  const particles = array(() => {
    particleBuffer = buffer(gl.ARRAY_BUFFER, scene.particleCount * 32, gl.DYNAMIC_DRAW);
    attribute(0, 4, 8, 0, 1);
    attribute(1, 4, 8, 4, 1);
  });

  let block = null;
  const use = (pass) => {
    gl.useProgram(pass.p);
    if (pass.u) gl.uniform4fv(pass.u, block);
  };

  function draw(frame) {
    block = frame.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1536, scene.rows, gl.RGBA, gl.FLOAT, frame.dynamic);
    gl.bindBuffer(gl.ARRAY_BUFFER, whiskerBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.whiskers);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.particles);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(programs.background);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    use(programs.cushion);
    gl.bindVertexArray(cushion);
    gl.drawElements(gl.TRIANGLES, scene.cushionCount, gl.UNSIGNED_INT, 0);

    use(programs.nose);
    gl.uniform1f(programs.nose.shells, 1);
    gl.bindVertexArray(coat);
    gl.drawElements(gl.TRIANGLES, scene.noseIndices, gl.UNSIGNED_INT, scene.coatIndices * 4);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.enable(gl.CULL_FACE);
    use(programs.coat);
    gl.uniform1f(programs.coat.shells, scene.shells);
    gl.drawElementsInstanced(gl.TRIANGLES, scene.coatIndices, gl.UNSIGNED_INT, 0, scene.shells);
    gl.disable(gl.CULL_FACE);

    use(programs.eye);
    gl.bindVertexArray(eyes);
    gl.drawElements(gl.TRIANGLES, scene.eyeCount, gl.UNSIGNED_INT, 0);

    gl.depthMask(false);
    use(programs.hair);
    gl.bindVertexArray(hairs);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, scene.hairCount);
    use(programs.whisker);
    gl.bindVertexArray(whiskers);
    gl.drawArrays(gl.TRIANGLES, 0, scene.whiskerVerts);
    gl.disable(gl.DEPTH_TEST);
    use(programs.particle);
    gl.bindVertexArray(particles);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.particleCount);
    gl.bindVertexArray(null);
  }
  return { draw };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para ver o gatinho em 3D.');

  const scene = loadScene();
  let renderer = createRenderer(gl, scene);
  let lost = false;
  let last = null;
  let seen = null;

  const frozen = Math.max(number('t', -1), -1);
  const pose = POSES.indexOf(query.get('pose')) + 1;
  const fixed = query.has('mx') || query.has('my');
  const pointer = { x: number('mx', 0.5), y: number('my', 0.5), present: fixed, down: false, click: false, leave: false, zoom: 1, start: null };

  const move = (e) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - box.left) / box.width;
    pointer.y = (e.clientY - box.top) / box.height;
    pointer.present = true;
  };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    move(e);
    pointer.down = true;
    pointer.leave = false;
    pointer.start = { x: e.clientX, y: e.clientY, time: e.timeStamp };
  });
  canvas.addEventListener('pointerup', (e) => {
    const s = pointer.start;
    // A short press that did not travel is a click or a tap.
    if (s && e.timeStamp - s.time < 350 && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 12) pointer.click = true;
    pointer.down = false;
    pointer.start = null;
    // A lifted finger is still there for the frame that reads its tap.
    if (e.pointerType !== 'mouse') pointer.leave = true;
  });
  canvas.addEventListener('pointercancel', () => {
    pointer.down = false;
    pointer.present = false;
  });
  document.documentElement.addEventListener('pointerleave', () => {
    pointer.present = false;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    pointer.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0011);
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
    const frame = scene.frame([pointer.x, pointer.y, +pointer.present, +pointer.down, +pointer.click, pointer.zoom, width / height, dt, +reduced.matches, frozen, pose, +small, +fixed, 0, 0, 0]);
    if (pointer.leave) pointer.present = false;
    pointer.leave = false;
    pointer.click = false;
    pointer.zoom = 1;
    seen = frame.events;
    sound.update(frame.events[0], frame.events[1], frame.events[7]);
    renderer.draw(frame);
    if (!status.hidden) status.hidden = true;
  }

  document.addEventListener('visibilitychange', () => {
    last = null;
    sound.visible(!document.hidden);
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
  window.cat = { sound: () => sound.probe(), mode: () => seen?.[2], paw: () => seen?.[4] };
  requestAnimationFrame(tick);
}

// Let the loading message paint before the geometry is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível abrir o gatinho neste navegador.');
  }
}, 0));
