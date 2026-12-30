// Bridge only: loads the WASM, forwards input and time, plays events, uploads buffers and draws.
/* global WASM, SHADERS, createSound, createInput */
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)').matches;
const small = Math.min(innerWidth, innerHeight) < 600 || coarse;
// ?gray shows the bare shapes with no coat.
const gray = query.has('gray');
const POSES = ['walk', 'trot', 'gallop', 'takeoff', 'apex', 'fall', 'land', 'crouch', 'slide', 'skid', 'sit', 'flip'];
const MAX_DPR = small ? 2 : 1.5;
const MAX_PIXELS = small ? 1400 * 900 : 1920 * 1080;
const SHADOW_SIZE = small ? 1024 : 2048;
const HINTS = {
  keys: [['Andar', 'WASD ou setas'], ['Correr', 'Shift'], ['Pular', 'Espaço (duas vezes: pulo duplo)'], ['Abaixar', 'C (ou Ctrl)'], ['Câmera', 'arraste ou clique para travar; roda aproxima'], ['Latir', 'E ou clique'], ['Voltar', 'R'], ['Pausa', 'Esc']],
  pad: [['Andar', 'alavanca esquerda'], ['Correr', 'RT ou clique da alavanca'], ['Pular', 'A (duas vezes: pulo duplo)'], ['Abaixar', 'B'], ['Câmera', 'alavanca direita'], ['Latir', 'X'], ['Voltar', 'Y'], ['Pausa', 'Menu']],
  touch: [['Andar', 'alavanca na tela'], ['Pular', 'botão Pular (duas vezes: pulo duplo)'], ['Abaixar', 'botão Abaixar'], ['Latir', 'botão Latir'], ['Câmera', 'arraste na tela']],
};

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

  const sizeBuffer = alloc(16);
  wasm.dog_sizes(+small, ...sizeBuffer);
  const [stride, maxVerts, maxIndices, hairFloats, hairs, bladeFloats, blades, uniforms, shells, inputFloats, outFloats, solids, itemCount, particleCount, decorCount] = u32(sizeBuffer);

  const verts = alloc(maxVerts * stride);
  const indices = alloc(maxIndices);
  const counts = alloc(4);
  wasm.dog_mesh(+small, ...verts, ...indices, ...counts);
  const [vertexCount, indexCount, furCount, overflow] = u32(counts);
  if (overflow) throw new Error('mesh buffers are too small');

  const hairBuffer = alloc(hairs * hairFloats);
  const made = alloc(1);
  wasm.dog_hairs(...verts, ...indices, ...counts, ...hairBuffer, ...made);
  const [hairCount] = u32(made);
  const bladeBuffer = alloc(blades * bladeFloats);
  wasm.dog_grass(...bladeBuffer);
  const propVerts = alloc(20000 * 9);
  const propIndices = alloc(90000);
  const ranges = alloc(14);
  const decor = alloc(decorCount * 8);
  wasm.dog_props(...propVerts, ...propIndices, ...ranges, ...decor);

  const game = alloc(32768);
  const input = alloc(inputFloats);
  const block = alloc(uniforms * 4);
  const boxes = alloc(solids * 8);
  const items = alloc(itemCount * 8);
  const bits = alloc(particleCount * 8);
  const out = alloc(outFloats);
  wasm.dog_start(game[0], number('cp', 0) >>> 0);
  return {
    stride, hairFloats, bladeFloats, shells, indexCount, furCount, hairCount, solids, itemCount, particleCount, decorCount,
    bladeCount: blades,
    verts: f32(verts).slice(0, vertexCount * stride),
    indices: u32(indices).slice(0, indexCount),
    hairs: f32(hairBuffer).slice(0, hairCount * hairFloats),
    blades: f32(bladeBuffer).slice(),
    propVerts: f32(propVerts).slice(),
    propIndices: u32(propIndices).slice(),
    ranges: u32(ranges).slice(),
    decor: f32(decor).slice(),
    frame(values) {
      f32(input).set(values);
      wasm.dog_frame(game[0], ...input, ...block, ...boxes, ...items, ...bits, ...out);
      return { block: f32(block), boxes: f32(boxes), items: f32(items), bits: f32(bits), out: f32(out) };
    },
  };
}

function createRenderer(gl, scene) {
  const source = (name) => SHADERS[name].replace(/\/\/#include (\w+)/g, (_, part) => SHADERS[`${part}.glsl`]);
  const header = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const compile = (type, text) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, header + text);
    gl.compileShader(shader);
    return shader;
  };
  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, source(vertex)), compile(gl.FRAGMENT_SHADER, fragment ? source(fragment) : 'void main() {}')];
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${vertex}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
    }
    const at = Object.fromEntries(['u', 'u_shadow', 'u_shells', 'u_mesh', 'u_sway', 'u_size'].map((name) => [name, gl.getUniformLocation(p, name)]));
    return { p, ...at };
  };
  const programs = {
    shadow: program('shadow.vert'),
    levelShadow: program('level_shadow.vert'),
    dog: program('dog.vert', 'dog.frag'),
    hair: program('hair.vert', 'hair.frag'),
    grass: program('grass.vert', 'grass.frag'),
    ground: program('ground.vert', 'ground.frag'),
    level: program('level.vert', 'level.frag'),
    prop: program('prop.vert', 'prop.frag'),
    particle: program('particle.vert', 'particle.frag'),
    background: program('screen.vert', 'background.frag'),
    overlay: program('screen.vert', 'overlay.frag'),
  };

  const buffer = (target, data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const attribute = (location, size, stride, offset, divisor) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };
  const vertexArray = (parts, indexData) => {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    for (const [data, stride, layout, divisor] of parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      for (const [location, size, offset] of layout) attribute(location, size, stride, offset, divisor);
    }
    if (indexData) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexData);
    return a;
  };
  const hold = (data, usage) => buffer(gl.ARRAY_BUFFER, data, usage);
  gl.bindVertexArray(null);
  const dogIndices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dogIndices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.indices, gl.STATIC_DRAW);
  const dog = vertexArray([[hold(scene.verts), scene.stride, [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 4, 10], [4, 3, 14], [5, 2, 17]], 0]], dogIndices);
  const hairs = vertexArray([[hold(scene.hairs), scene.hairFloats, [[0, 4, 0], [1, 4, 4], [2, 4, 8], [3, 4, 12], [4, 4, 16]], 1]]);
  const grass = vertexArray([[hold(scene.blades), scene.bladeFloats, [[0, 4, 0], [1, 3, 4]], 1]]);
  const propData = hold(scene.propVerts);
  gl.bindVertexArray(null);
  const propIndices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, propIndices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.propIndices, gl.STATIC_DRAW);
  const boxData = hold(scene.solids * 32, gl.DYNAMIC_DRAW);
  const level = vertexArray([[propData, 9, [[0, 3, 0], [1, 3, 3], [2, 3, 6]], 0], [boxData, 8, [[3, 4, 0], [4, 4, 4]], 1]], propIndices);

  // One instance list for each mesh: the items change each frame, the decor never does.
  const itemData = hold(scene.itemCount * 32, gl.DYNAMIC_DRAW);
  const decorList = [[], [], [], [], [], []];
  for (let i = 0; i < scene.decorCount; i++) {
    const row = scene.decor.subarray(i * 8, i * 8 + 8);
    if (row[5] > 0) decorList[row[3]].push(...row);
  }
  const propArray = (instances) => vertexArray([[propData, 9, [[0, 3, 0], [1, 3, 3], [2, 3, 6]], 0], [instances, 8, [[3, 4, 0], [4, 4, 4]], 1]], propIndices);
  const decor = decorList.map((list) => (list.length ? { array: propArray(hold(new Float32Array(list))), count: list.length / 8 } : null));
  const moving = [0, 1, 2].map(() => {
    const data = hold(scene.itemCount * 32, gl.DYNAMIC_DRAW);
    return { data, array: propArray(data), count: 0, list: new Float32Array(scene.itemCount * 8) };
  });
  const bitData = hold(scene.particleCount * 32, gl.DYNAMIC_DRAW);
  const particles = vertexArray([[bitData, 8, [[0, 4, 0], [1, 4, 4]], 1]]);
  const empty = gl.createVertexArray();
  gl.bindVertexArray(null);

  const shadowMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) {
    gl.texParameteri(gl.TEXTURE_2D, key, value);
  }
  const shadowFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);

  const range = (mesh) => [scene.ranges[mesh * 2 + 1], gl.UNSIGNED_INT, scene.ranges[mesh * 2] * 4];
  function drawProp(mesh, set) {
    if (!set || !set.count) return;
    gl.uniform1f(programs.prop.u_mesh, mesh);
    gl.uniform1f(programs.prop.u_sway, mesh === 4 ? 1 : 0);
    gl.bindVertexArray(set.array);
    const [count, type, offset] = range(mesh);
    gl.drawElementsInstanced(gl.TRIANGLES, count, type, offset, set.count);
  }

  function draw(frame) {
    const { block } = frame;
    // Fewer shells from afar: each one costs a pass over the whole dog.
    const far = frame.out[8];
    const shells = Math.round(scene.shells * (far < 2.2 ? 1 : far < 3.8 ? 0.72 : far < 6 ? 0.55 : 0.4));
    for (const set of moving) set.count = 0;
    for (let i = 0; i < scene.itemCount; i++) {
      const row = frame.items.subarray(i * 8, i * 8 + 8);
      if (row[5] <= 0) continue;
      const set = moving[row[3]];
      set.list.set(row, set.count++ * 8);
    }
    for (const set of moving) {
      gl.bindBuffer(gl.ARRAY_BUFFER, set.data);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, set.list);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, boxData);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.boxes);
    gl.bindBuffer(gl.ARRAY_BUFFER, bitData);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.bits);

    const use = (pass) => {
      gl.useProgram(pass.p);
      gl.uniform4fv(pass.u, block);
      if (pass.u_shadow) gl.uniform1i(pass.u_shadow, 0);
    };
    const boxRange = range(6);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    // The shadow map must not stay bound for sampling while it is written.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(programs.levelShadow);
    gl.bindVertexArray(level);
    gl.drawElementsInstanced(gl.TRIANGLES, ...boxRange, scene.solids);
    use(programs.shadow);
    gl.bindVertexArray(dog);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    use(programs.background);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    use(programs.dog);
    gl.uniform1f(programs.dog.u_shells, shells);
    gl.bindVertexArray(dog);
    gl.drawElements(gl.TRIANGLES, scene.indexCount, gl.UNSIGNED_INT, 0);
    use(programs.level);
    gl.bindVertexArray(level);
    gl.drawElementsInstanced(gl.TRIANGLES, ...boxRange, scene.solids);
    use(programs.ground);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    use(programs.prop);
    decor.forEach((set, mesh) => drawProp(mesh, set));
    moving.forEach((set, mesh) => drawProp(mesh, set));
    use(programs.grass);
    gl.bindVertexArray(grass);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 6, scene.bladeCount);

    // Coverage from alpha needs no sorting of the strands.
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    use(programs.dog);
    gl.bindVertexArray(dog);
    gl.enable(gl.CULL_FACE);
    gl.drawElementsInstanced(gl.TRIANGLES, scene.furCount, gl.UNSIGNED_INT, 0, shells + 1);
    gl.disable(gl.CULL_FACE);
    if (!gray) {
      use(programs.hair);
      gl.bindVertexArray(hairs);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, scene.hairCount);
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    use(programs.particle);
    gl.bindVertexArray(particles);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.particleCount);
    if (block[17 * 4] > 0.01 || block[17 * 4 + 1] > 0) {
      gl.disable(gl.DEPTH_TEST);
      use(programs.overlay);
      gl.uniform2f(programs.overlay.u_size, canvas.width, canvas.height);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.depthMask(true);
  }
  return { draw };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para jogar.');

  const scene = loadScene();
  let renderer = createRenderer(gl, scene);
  let lost = false;
  let last = null;
  let paused = false;
  let drawn = 0;

  const sound = createSound();
  const ui = {
    count: document.querySelector('.count'),
    bones: document.querySelector('[data-bones]'),
    balls: document.querySelector('[data-balls]'),
    mute: document.querySelector('.mute'),
    hint: document.querySelector('.hint'),
    soundHint: document.querySelector('.sound-hint'),
    win: document.querySelector('.win'),
    touch: document.querySelector('.touch'),
    dialog: document.querySelector('dialog'),
    controls: document.querySelector('dl'),
    resume: document.querySelector('[data-resume]'),
    soundToggle: document.querySelector('[data-sound]'),
  };
  let device = coarse ? 'touch' : 'keys';
  let hintUntil = performance.now() + 9000;
  const showControls = () => {
    ui.controls.replaceChildren(...HINTS[device].flatMap(([action, how]) => {
      const term = document.createElement('dt');
      const text = document.createElement('dd');
      term.textContent = action;
      text.textContent = how;
      return [term, text];
    }));
    const short = { keys: 'WASD anda, Espaço pula, Shift corre, C abaixa, E late, Esc pausa', pad: 'Alavanca anda, A pula, RT corre, B abaixa, X late, Menu pausa', touch: 'Use a alavanca e os botões; arraste para girar a câmera' };
    ui.hint.textContent = short[device];
    ui.touch.hidden = device !== 'touch';
    hintUntil = performance.now() + 7000;
  };
  let gesture = false;
  const input = createInput(canvas, (name) => {
    device = name;
    showControls();
  }, () => {
    // Once the game is played, the canvas needs no focus ring.
    document.body.classList.add('playing');
    gesture = true;
    sound.unlock();
  });
  showControls();

  const toggleSound = () => {
    sound.unlock();
    sound.mute(!sound.muted());
    for (const button of [ui.mute, ui.soundToggle]) {
      button.textContent = sound.muted() ? 'Som desligado' : 'Som ligado';
    }
    ui.mute.setAttribute('aria-pressed', String(sound.muted()));
  };
  ui.mute.addEventListener('click', toggleSound);
  ui.soundToggle.addEventListener('click', toggleSound);
  let wantPause = false;
  ui.resume.addEventListener('click', () => {
    wantPause = true;
  });
  // Esc closes a dialog on its own; the game must follow.
  ui.dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    wantPause = true;
  });

  const frozen = Math.max(number('t', -1), query.has('pose') ? 0 : -1);
  const pose = POSES.indexOf(query.get('pose')) + 1;
  let firstLook = (-number('yaw', 0) * Math.PI) / 180 / 3.4;
  let firstZoom = number('zoom', 1);

  function interface_(out, pressed, now) {
    ui.bones.textContent = out[0];
    ui.balls.textContent = out[1];
    paused = out[3] > 0.5;
    if (paused && !ui.dialog.open) {
      input.release();
      document.exitPointerLock?.();
      ui.dialog.showModal();
      ui.resume.focus();
    } else if (!paused && ui.dialog.open) {
      ui.dialog.close();
      canvas.focus();
    }
    if (paused && (pressed.up || pressed.down)) (document.activeElement === ui.resume ? ui.soundToggle : ui.resume).focus();
    if (paused && pressed.accept && device === 'pad') document.activeElement?.click();
    ui.win.hidden = out[6] < 0.5;
    ui.hint.hidden = paused || now > hintUntil;
    ui.soundHint.hidden = !(gesture && sound.blocked() && !sound.muted() && out[6] < 0.5);
    const events = out[15];
    for (let i = 0; i < events; i++) {
      const type = out[16 + i * 2];
      const strength = out[17 + i * 2];
      sound.play(type, strength);
      if (type === 4) input.vibrate(Math.min(0.15 + strength * 0.6, 1), 0.25, strength > 0.9 ? 180 : 70);
      if (type === 9) input.vibrate(0.8, 0.5, 160);
    }
    sound.tick();
  }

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
    const raw = input.read();
    const pause = raw.pause !== wantPause;
    wantPause = false;
    const frame = scene.frame([raw.x, raw.y, raw.lookX + firstLook, raw.lookY, raw.zoom * firstZoom, +raw.jumpHeld, +(raw.jump && !paused), +raw.crouch, +raw.sprint, +(raw.bark && !paused), +(raw.restart && !paused), +pause, width / height, dt, +reduced.matches, frozen, raw.stickX, raw.stickY, pose, number('phase', 0)]);
    firstLook = 0;
    firstZoom = 1;
    if (gray) frame.block[13 * 4 + 3] = 1;
    interface_(frame.out, raw, now);
    renderer.draw(frame);
    drawn++;
    // The driver compiles the shaders at the first draw: wait for it here, behind the loading text.
    if (drawn === 1) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    if (drawn < 3) return;
    // Read by the automated playthrough.
    window.__dog = { bones: frame.out[0], balls: frame.out[1], paused, checkpoint: frame.out[4], fade: frame.out[5], done: frame.out[6], time: frame.out[7], x: frame.out[9], y: frame.out[10], z: frame.out[11], yaw: frame.out[12], grounded: frame.out[13], crouched: frame.out[14] };
    if (!status.hidden) {
      status.hidden = true;
      ui.count.hidden = false;
      ui.mute.hidden = false;
      canvas.focus();
    }
  }

  document.addEventListener('visibilitychange', () => {
    last = null;
    input.release();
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
  requestAnimationFrame(tick);
}

// Let the loading message paint before the geometry is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível iniciar o jogo neste navegador.');
  }
}, 0));
