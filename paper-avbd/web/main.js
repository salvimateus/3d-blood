// Bridge only: loads the WASM, forwards the input and the time, uploads buffers, draws and plays sounds.
/* global WASM, SHADERS, createSound */
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const canvas = $('canvas');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const coarse = matchMedia('(pointer: coarse)').matches;
const MAX_DPR = coarse ? 2 : 1.5;
const MAX_PIXELS = coarse ? 1500 * 900 : 2560 * 1440;
const SHADOW_SIZE = coarse ? 1024 : 2048;
const CAPACITY = 900;
const INSTANCE = 14;
const PARTICLES = 420;
const STAGES = ['Torre', 'Ponte pênsil', 'Casa', 'Modo livre', 'Pêndulo de 50 corpos', 'Casa de cartas', 'Bola na malha', 'Fileira de molas'];
const LAB = 4;
const ITERATIONS = [1, 5, 10, 100];
const METHOD_NAMES = ['AVBD (artigo)', 'Impulsos sequenciais', 'VBD (só penalidade)'];
const ABOUT = [
  'Bola 50.000 vezes mais pesada que um elo. Figura 7 do artigo.',
  'As bolas rolam na base das cartas. Figura 6 do artigo.',
  'Bola de 200 kg numa malha de 169 placas de 0,2 kg. Inspirada na figura 12.',
  'Molas com rigidez 1e4 e 1e8 alternadas. Figura 4 do artigo.',
];
const VERDICT = [
  (a, b, peak) => `esticamento ${a.toFixed(1)}% (pico ${peak.toFixed(1)}%)`,
  (a) => `cartas caídas ${a.toFixed(0)}%`,
  (a, b) => `bola a ${a.toFixed(1)} m do chão · maior folga ${b.toFixed(1)} cm`,
  (a, b) => `flecha ${a.toFixed(1)} cm · mola mais longa +${b.toFixed(0)}%`,
];
const INPUT = { dt: 0, steer: 1, throttle: 2, brake: 3, armX: 4, armY: 5, mouseX: 6, mouseY: 7, reel: 8, wheel: 9, magnet: 10, tool: 11, restart: 12, level: 13, method: 14, spawn: 15, orbit: 16, aspect: 17, iterations: 19 };
const HUD = { level: 0, hits: 1, fallen: 2, targets: 3, stars: 4, tool: 5, attached: 6, length: 7, speed: 8, bodies: 9, contacts: 10, stretch: 11, method: 12, flipped: 13, time: 14, first: 22, second: 23 };
const TOOLS = ['bola', 'garra', 'para-choque'];
const HINTS = {
  keys: 'WASD dirige · setas ou arrastar com o mouse movem o braço · roda ou Z/C mudam a corrente · Espaço ímã · X ferramenta · B freio · R reinicia',
  pad: 'Analógico esquerdo dirige · direito move o braço · RT/LT corrente · A ímã · X ferramenta · B freio · Y reinicia · LB/RB câmera · Menu pausa',
  touch: 'Alavanca dirige · arraste na tela para mover o braço · dois dedos giram a câmera',
  lab: 'Laboratório: 1 a 4 cena · M método · K iterações · Espaço lança · R reinicia · arraste com o botão direito ou Q/E para girar · controle: A lança, Voltar método, direcional cena e iterações',
};

function fail(message) {
  const status = $('[data-status]');
  status.textContent = message;
  status.hidden = false;
}

function loadWasm() {
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
    return [pointer, length];
  };
  return { wasm, alloc };
}

function createScene() {
  const { wasm, alloc } = loadWasm();
  const sizes = { input: 20, out: 4 * CAPACITY * INSTANCE, particles: PARTICLES * 8, uniforms: 40, counts: 8, events: 80, hud: 24 };
  const buffers = Object.fromEntries(Object.entries(sizes).map(([name, length]) => [name, alloc(length)]));
  // A view must be made again after a call that can grow the memory.
  const f32 = ([pointer, length]) => new Float32Array(wasm.memory.buffer, pointer, length);
  const u32 = ([pointer, length]) => new Uint32Array(wasm.memory.buffer, pointer, length);

  const vertices = alloc(20000);
  const indices = alloc(20000);
  const ranges = alloc(8);
  const floats = wasm.crane_meshes(...vertices, ...indices, ...ranges);
  const meshes = { vertices: f32(vertices).slice(0, floats), indices: u32(indices).slice(), ranges: u32(ranges).slice() };

  let handle = null;
  return {
    meshes,
    start(level, method) { handle = wasm.crane_new(level, method); },
    frame(input) {
      f32(buffers.input).set(input);
      wasm.crane_frame(handle, ...buffers.input, ...buffers.out, ...buffers.particles, ...buffers.uniforms, ...buffers.counts, ...buffers.events, ...buffers.hud);
      return { out: f32(buffers.out), particles: f32(buffers.particles), u: f32(buffers.uniforms), counts: u32(buffers.counts), events: f32(buffers.events), hud: f32(buffers.hud) };
    },
  };
}

function createRenderer(gl, meshes) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const uniforms = {};
    for (const name of ['uView', 'uLight', 'uEye', 'uSun', 'uMesh', 'uShadow']) uniforms[name] = gl.getUniformLocation(p, name);
    return { p, u: uniforms };
  };
  const scene = program(`${SHADERS['common.glsl']}\n${SHADERS['scene.vert']}`, SHADERS['scene.frag']);
  const depth = program(`${SHADERS['common.glsl']}\n${SHADERS['shadow.vert']}`, SHADERS['shadow.frag']);
  const dust = program(SHADERS['dust.vert'], SHADERS['dust.frag']);
  const sky = program(SHADERS['sky.vert'], SHADERS['sky.frag']);

  const solid = gl.createVertexArray();
  gl.bindVertexArray(solid);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, meshes.vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, meshes.indices, gl.STATIC_DRAW);
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, 4 * CAPACITY * INSTANCE * 4, gl.DYNAMIC_DRAW);
  for (let i = 2; i <= 6; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribDivisor(i, 1);
  }

  const puffs = gl.createVertexArray();
  gl.bindVertexArray(puffs);
  const puffData = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, puffData);
  gl.bufferData(gl.ARRAY_BUFFER, PARTICLES * 32, gl.DYNAMIC_DRAW);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  const empty = gl.createVertexArray();

  const shadowMap = gl.createTexture();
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

  const drawSolids = (shader, counts) => {
    gl.bindVertexArray(solid);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let mesh = 0; mesh < 4; mesh++) {
      if (!counts[mesh]) continue;
      const at = mesh * CAPACITY * INSTANCE * 4;
      for (const [index, size, offset] of [[2, 3, 0], [3, 4, 12], [4, 3, 28], [5, 3, 40], [6, 1, 52]]) gl.vertexAttribPointer(index, size, gl.FLOAT, false, INSTANCE * 4, at + offset);
      gl.uniform1i(shader.u.uMesh, mesh);
      gl.drawElementsInstanced(gl.TRIANGLES, meshes.ranges[mesh * 2 + 1], gl.UNSIGNED_INT, meshes.ranges[mesh * 2] * 4, counts[mesh]);
    }
  };

  return (frame) => {
    const { out, particles, u, counts } = frame;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let mesh = 0; mesh < 4; mesh++) {
      if (counts[mesh]) gl.bufferSubData(gl.ARRAY_BUFFER, mesh * CAPACITY * INSTANCE * 4, out, mesh * CAPACITY * INSTANCE, counts[mesh] * INSTANCE);
    }
    const view = u.subarray(0, 16);
    const light = u.subarray(16, 32);
    const eye = u.subarray(32, 35);
    const sun = u.subarray(36, 39);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth.p);
    gl.uniformMatrix4fv(depth.u.uLight, false, light);
    gl.disable(gl.CULL_FACE);
    drawSolids(depth, counts);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(scene.p);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.uniform1i(scene.u.uShadow, 0);
    gl.uniformMatrix4fv(scene.u.uView, false, view);
    gl.uniformMatrix4fv(scene.u.uLight, false, light);
    gl.uniform3fv(scene.u.uEye, eye);
    gl.uniform3fv(scene.u.uSun, sun);
    drawSolids(scene, counts);

    gl.useProgram(sky.p);
    gl.bindVertexArray(empty);
    gl.depthFunc(gl.LEQUAL);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);

    if (counts[4]) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(dust.p);
      gl.uniformMatrix4fv(dust.u.uView, false, view);
      gl.uniform3fv(dust.u.uEye, eye);
      gl.bindVertexArray(puffs);
      gl.bindBuffer(gl.ARRAY_BUFFER, puffData);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particles, 0, counts[4] * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts[4]);
    }
    gl.bindVertexArray(null);
  };
}

/// Collects the three devices. Presses are latched until the next frame reads them.
function createControls(state, sound) {
  const held = new Set();
  const press = { magnet: 0, tool: 0, restart: 0, level: 0, spawn: 0 };
  const touch = { x: 0, y: 0, longer: 0, shorter: 0, brake: 0 };
  let mouseX = 0;
  let mouseY = 0;
  let wheel = 0;
  let orbit = 0;
  let previousPad = [];

  const device = (name) => {
    if (state.device === name) return;
    state.device = name;
    $('[data-hints]').textContent = HINTS[name];
    for (const el of $$('[data-touch]')) el.hidden = name !== 'touch';
    document.body.classList.toggle('touch', name === 'touch');
  };
  device(coarse ? 'touch' : 'keys');
  if (!coarse) $('[data-hints]').textContent = HINTS.keys;

  const setMethod = (method) => {
    state.method = method;
    $('[data-do="method"]').setAttribute('aria-pressed', String(method !== 0));
    state.notice(`${METHOD_NAMES[method]}, mesmas iterações. A cena reiniciou.`);
  };

  const action = (name) => {
    if (name === 'restart') press.restart = 1;
    else if (name === 'magnet') press.magnet = 1;
    else if (name === 'tool') press.tool = 1;
    else if (name === 'next') press.level = ((state.level + 1) % 4) + 1;
    else if (name === 'lab') press.level = LAB + 1;
    else if (name === 'method') {
      // The laboratory also offers plain VBD.
      const next = state.level >= LAB ? { 0: 2, 2: 1, 1: 0 }[state.method] : 1 - state.method;
      setMethod(next);
    } else if (name === 'numbers') {
      state.numbers = !state.numbers;
      $('[data-do="numbers"]').setAttribute('aria-pressed', String(state.numbers));
      $('[data-numbers]').hidden = !state.numbers;
    } else if (name === 'mute') {
      sound.mute(!sound.muted);
      $('[data-do="mute"]').setAttribute('aria-pressed', String(sound.muted));
      $('[data-do="mute"]').textContent = sound.muted ? 'Mudo' : 'Som';
    } else if (name === 'pause') {
      state.paused = !state.paused;
      $('[data-do="pause"]').setAttribute('aria-pressed', String(state.paused));
      state.notice(state.paused ? 'Pausado' : '');
    }
  };

  const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyB', 'ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyC', 'KeyQ', 'KeyE']);
  const ACTIONS = { Space: 'magnet', KeyX: 'tool', KeyR: 'restart', KeyM: 'method', KeyN: 'mute', KeyP: 'pause', Escape: 'pause', KeyI: 'numbers' };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    sound.start();
    // A focused button keeps its own Enter and Space.
    if (e.target.closest?.('button') && (e.code === 'Enter' || e.code === 'Space')) return;
    if (KEYS.has(e.code)) held.add(e.code);
    else if (ACTIONS[e.code]) { if (!e.repeat) action(ACTIONS[e.code]); }
    else if (/^Digit[1-4]$/.test(e.code)) press.level = +e.code.slice(5) + (state.level >= LAB ? LAB : 0);
    else if (e.code === 'KeyL') action('lab');
    else if (e.code === 'KeyK') state.iterations = ITERATIONS[(ITERATIONS.indexOf(state.iterations) + 1) % ITERATIONS.length];
    else if (/^Digit[789]$/.test(e.code)) press.spawn = +e.code.slice(5) - 6;
    else return;
    e.preventDefault();
    device('keys');
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());

  const pointers = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    sound.start();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
    device(e.pointerType === 'touch' ? 'touch' : 'keys');
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = (e.clientX - p.x) / innerHeight;
    const dy = (e.clientY - p.y) / innerHeight;
    p.x = e.clientX;
    p.y = e.clientY;
    if (p.button === 2 || pointers.size > 1) orbit += (dx * 2.5) / Math.max(pointers.size, 1);
    else {
      mouseX += dx * 3.2;
      mouseY -= dy * 1.8;
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    wheel += Math.sign(e.deltaY) * 0.18;
  }, { passive: false });

  const stick = $('[data-stick]');
  const moveStick = (e) => {
    const box = stick.getBoundingClientRect();
    let x = (e.clientX - box.left) / box.width * 2 - 1;
    let y = (e.clientY - box.top) / box.height * 2 - 1;
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    touch.x = x;
    touch.y = y;
    stick.firstElementChild.style.translate = `${x * 70}% ${y * 70}%`;
  };
  stick.addEventListener('pointerdown', (e) => { sound.start(); stick.setPointerCapture(e.pointerId); moveStick(e); });
  stick.addEventListener('pointermove', (e) => { if (stick.hasPointerCapture(e.pointerId)) moveStick(e); });
  for (const type of ['pointerup', 'pointercancel']) stick.addEventListener(type, () => { touch.x = touch.y = 0; stick.firstElementChild.style.translate = ''; });

  for (const button of $$('[data-hold]')) {
    button.addEventListener('pointerdown', (e) => { sound.start(); button.setPointerCapture(e.pointerId); touch[button.dataset.hold] = 1; });
    for (const type of ['pointerup', 'pointercancel']) button.addEventListener(type, () => { touch[button.dataset.hold] = 0; });
  }
  for (const button of $$('[data-do]')) button.addEventListener('click', () => { sound.start(); action(button.dataset.do); });
  for (const button of $$('[data-level]')) button.addEventListener('click', () => { sound.start(); press.level = +button.dataset.level + 1; });
  for (const button of $$('[data-spawn]')) button.addEventListener('click', () => { sound.start(); press.spawn = +button.dataset.spawn; });
  for (const button of $$('[data-scene]')) button.addEventListener('click', () => { sound.start(); press.level = LAB + +button.dataset.scene + 1; });
  for (const button of $$('[data-solver]')) button.addEventListener('click', () => { sound.start(); setMethod(+button.dataset.solver); });
  for (const button of $$('[data-iterations]')) button.addEventListener('click', () => { sound.start(); state.iterations = +button.dataset.iterations; });

  addEventListener('gamepadconnected', () => state.notice('Controle conectado'));
  addEventListener('gamepaddisconnected', () => { state.notice('Controle desconectado'); previousPad = []; });

  // Radial dead zone with a rescaled range.
  const radial = (x = 0, y = 0) => {
    const length = Math.hypot(x, y);
    if (length < 0.18) return [0, 0];
    const scale = Math.min((length - 0.18) / 0.82, 1) / length;
    return [x * scale, y * scale];
  };

  // A system can list virtual devices at any index. The controller in use is the last one that the player moved.
  // A change counts, not a size, because a device can rest away from zero.
  const rest = new Map();
  let chosen = null;
  const activePad = () => {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
    for (const index of rest.keys()) {
      if (pads.some((p) => p.index === index)) continue;
      rest.delete(index);
      if (chosen === index) chosen = null;
    }
    for (const pad of pads) {
      const values = [...pad.axes, ...pad.buttons.map((b) => b.value)];
      const before = rest.get(pad.index);
      if (before && !values.some((v, i) => Math.abs(v - before[i]) > 0.3)) continue;
      if (before) chosen = pad.index;
      rest.set(pad.index, values);
    }
    return pads.find((p) => p.index === chosen) ?? pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
  };
  // The standard layout. Xbox controllers on Linux can come without the mapping.
  const currentPad = () => {
    const pad = activePad();
    if (!pad || pad.mapping === 'standard' || pad.axes.length < 6 || !/xbox|x-box|045e/i.test(pad.id)) return pad;
    const button = (i) => pad.buttons[i] ?? { pressed: false, value: 0 };
    const axis = (i) => pad.axes[i] ?? 0;
    const trigger = (i) => ({ pressed: axis(i) > -0.3, value: (axis(i) + 1) / 2 });
    const cross = (pressed) => ({ pressed, value: +pressed });
    return {
      vibrationActuator: pad.vibrationActuator,
      axes: [axis(0), axis(1), axis(3), axis(4)],
      buttons: [button(0), button(1), button(2), button(3), button(4), button(5), trigger(2), trigger(5), button(6), button(7),
        button(9), button(10), cross(axis(7) < -0.5), cross(axis(7) > 0.5), cross(axis(6) < -0.5), cross(axis(6) > 0.5)],
    };
  };

  return {
    device,
    pad: currentPad,
    action,
    read(input, dt) {
      const key = (...codes) => (codes.some((c) => held.has(c)) ? 1 : 0);
      let steer = key('KeyD') - key('KeyA');
      let throttle = key('KeyW') - key('KeyS');
      let armX = key('ArrowRight') - key('ArrowLeft');
      let armY = key('ArrowUp') - key('ArrowDown');
      let reel = key('KeyC') - key('KeyZ');
      let brake = key('KeyB', 'ShiftLeft', 'ShiftRight');
      orbit += (key('KeyE') - key('KeyQ')) * dt * 1.4;

      const pad = currentPad();
      if (pad) {
        const down = pad.buttons.map((b) => b.pressed || b.value > 0.5);
        const edge = (i) => down[i] && !previousPad[i];
        const [lx, ly] = radial(pad.axes[0], pad.axes[1]);
        const [rx, ry] = radial(pad.axes[2], pad.axes[3]);
        const triggers = (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0);
        if (lx || ly || rx || ry || Math.abs(triggers) > 0.05 || down.some(Boolean)) {
          device('pad');
          if (navigator.userActivation?.hasBeenActive) sound.start();
        }
        if (lx || ly) { steer = lx; throttle = -ly; }
        if (rx || ry) { armX = rx; armY = -ry; }
        if (Math.abs(triggers) > 0.05) reel = triggers;
        if (down[1]) brake = 1;
        orbit += ((down[5] ? 1 : 0) - (down[4] ? 1 : 0)) * dt * 1.4;
        if (edge(0)) state.won ? action('next') : action('magnet');
        if (edge(2)) action('tool');
        if (edge(3)) action('restart');
        if (edge(9)) action('pause');
        if (edge(8)) action('method');
        if (edge(14)) press.level = ((state.level + 7) % 8) + 1;
        if (edge(15)) press.level = ((state.level + 1) % 8) + 1;
        if (state.level >= LAB && (edge(12) || edge(13))) {
          const at = ITERATIONS.indexOf(state.iterations) + (edge(12) ? 1 : -1);
          state.iterations = ITERATIONS[Math.min(Math.max(at, 0), ITERATIONS.length - 1)];
        }
        if (edge(12)) press.spawn = 1;
        if (edge(13)) press.spawn = 2;
        if (edge(11)) press.spawn = 3;
        previousPad = down;
      }
      if (touch.x || touch.y) { steer = touch.x; throttle = -touch.y; }
      reel += touch.longer - touch.shorter;
      brake ||= touch.brake;

      input[INPUT.steer] = steer;
      input[INPUT.throttle] = throttle;
      input[INPUT.brake] = brake;
      input[INPUT.armX] = armX;
      input[INPUT.armY] = armY;
      input[INPUT.mouseX] = mouseX;
      input[INPUT.mouseY] = mouseY;
      input[INPUT.reel] = Math.max(-1, Math.min(1, reel));
      input[INPUT.wheel] = wheel;
      input[INPUT.orbit] = orbit;
      for (const name of ['magnet', 'tool', 'restart', 'level', 'spawn']) {
        input[INPUT[name]] = press[name];
        press[name] = 0;
      }
      mouseX = mouseY = wheel = orbit = 0;
      return throttle;
    },
  };
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para este jogo.');

  const sound = createSound();
  let noticeTimer = 0;
  const state = {
    device: '', level: Math.min(Math.max(number('level', 1) - 1, 0), 7) | 0, method: Math.min(Math.max(number('method', 0), 0), 2) | 0,
    iterations: ITERATIONS.includes(number('iterations', 10)) ? number('iterations', 10) : 10,
    numbers: false, paused: false, won: false,
    notice(text) {
      const el = $('[data-notice]');
      el.textContent = text;
      el.hidden = !text;
      clearTimeout(noticeTimer);
      if (text && !state.paused) noticeTimer = setTimeout(() => { el.hidden = true; }, 3500);
    },
  };
  const scene = createScene();
  scene.start(state.level, state.method);
  let renderer = createRenderer(gl, scene.meshes);
  let lost = false;
  const controls = createControls(state, sound);
  if (state.method) $('[data-do="method"]').setAttribute('aria-pressed', 'true');
  if (query.has('numbers')) controls.action('numbers');

  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight)));
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  };

  const input = new Float32Array(20);
  const stats = { frames: [], step: [], stretchPeak: 0 };
  const shown = {};
  const set = (selector, text) => {
    if (shown[selector] === text) return;
    shown[selector] = text;
    $(selector).textContent = text;
  };

  const update = (frame) => {
    const h = frame.hud;
    const level = h[HUD.level];
    if (level !== state.level) stats.stretchPeak = 0;
    state.level = level;
    const lab = level >= LAB;
    // A stage of the game has no plain VBD.
    if (!lab && state.method === 2) state.method = 0;
    set('[data-stage]', `${STAGES[level]}${state.method && !lab ? ' (método comum)' : ''}`);
    document.body.classList.toggle('lab', lab);
    for (const el of $$('[data-lab]')) el.hidden = !lab;
    for (const button of $$('[data-level]')) button.setAttribute('aria-pressed', String(+button.dataset.level === Math.min(level, LAB)));
    for (const button of $$('[data-spawn]')) button.hidden = level !== 3;
    if (lab) {
      // The judgement resets with the scene, so the peak follows its clock.
      if (h[HUD.time] < 0.1) stats.stretchPeak = 0;
      stats.stretchPeak = Math.max(stats.stretchPeak, h[HUD.first]);
      set('[data-targets]', ABOUT[level - LAB]);
      set('[data-hits]', `${METHOD_NAMES[state.method]} · ${state.iterations} iterações: ${VERDICT[level - LAB](h[HUD.first], h[HUD.second], stats.stretchPeak)}`);
      for (const button of $$('[data-scene]')) button.setAttribute('aria-pressed', String(+button.dataset.scene === level - LAB));
      for (const button of $$('[data-solver]')) button.setAttribute('aria-pressed', String(+button.dataset.solver === state.method));
      for (const button of $$('[data-iterations]')) button.setAttribute('aria-pressed', String(+button.dataset.iterations === state.iterations));
    } else {
      set('[data-targets]', h[HUD.targets] ? `Alvos ${h[HUD.fallen]}/${h[HUD.targets]}` : 'Monte e derrube à vontade');
      set('[data-hits]', `Golpes ${h[HUD.hits]} · ${TOOLS[h[HUD.tool]]}${h[HUD.tool] < 2 ? (h[HUD.attached] ? ' presa' : ' solta') : ''}${h[HUD.first] >= 1 ? ' · sapatas no chão' : ''}`);
    }
    const hint = lab && state.device !== 'touch' ? HINTS.lab : HINTS[state.device];
    set('[data-hints]', hint);

    const won = h[HUD.stars] > 0;
    if (won !== state.won) {
      state.won = won;
      $('[data-win]').hidden = !won;
      if (won) {
        set('[data-stars]', '★'.repeat(h[HUD.stars]) + '☆'.repeat(3 - h[HUD.stars]));
        set('[data-summary]', `Golpes: ${h[HUD.hits]}`);
      }
    }
    if (h[HUD.flipped]) state.notice('O caminhão tombou. Reinicie (R ou Y).');

    if (!lab) stats.stretchPeak = Math.max(stats.stretchPeak, h[HUD.stretch]);
    if (state.numbers) {
      const average = (list) => list.reduce((a, b) => a + b, 0) / Math.max(list.length, 1);
      set('[data-numbers]', [
        METHOD_NAMES[state.method],
        `${lab ? state.iterations : 10} iterações por passo`,
        `corpos ${h[HUD.bodies]} · contatos ${h[HUD.contacts]}`,
        `física ${average(stats.step).toFixed(1)} ms por quadro`,
        `quadros ${(1000 / Math.max(average(stats.frames), 1)).toFixed(0)}/s`,
        ...(lab ? [] : [`corrente ${h[HUD.length].toFixed(1)} m · massa 1000:1`,
        `esticamento ${h[HUD.stretch].toFixed(1)}% (pico ${stats.stretchPeak.toFixed(1)}%)`]),
      ].join('\n'));
    }

    for (let i = 0; i < frame.counts[5]; i++) {
      const [kind, strength, material, pan] = frame.events.subarray(i * 4, i * 4 + 4);
      if (kind === 7) {
        const actuator = controls.pad()?.vibrationActuator;
        if (actuator?.playEffect) actuator.playEffect('dual-rumble', { duration: 60 + strength * 180, strongMagnitude: Math.min(strength * 1.4, 1), weakMagnitude: strength }).catch(() => {});
        else if (state.device === 'touch' && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(10 + strength * 50));
      } else sound.play(kind, strength, material, pan);
    }
  };

  const step = (dt) => {
    input[INPUT.dt] = dt;
    input[INPUT.method] = state.method;
    input[INPUT.iterations] = state.iterations;
    input[INPUT.aspect] = canvas.width / canvas.height;
    const began = performance.now();
    const frame = scene.frame(input);
    stats.step.push(performance.now() - began);
    if (stats.step.length > 60) stats.step.shift();
    return frame;
  };

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; fail('Contexto gráfico perdido. Aguarde…'); });
  canvas.addEventListener('webglcontextrestored', () => { renderer = createRenderer(gl, scene.meshes); lost = false; $('[data-status]').hidden = true; });

  resize();
  // ?t=SECONDS runs that much with no input and freezes, for repeatable screenshots.
  const frozen = number('t', -1);
  input[INPUT.orbit] = (number('yaw', 0) * Math.PI) / 180;
  let frame = null;
  if (frozen >= 0) {
    step(1 / 60);
    input[INPUT.orbit] = 0;
    for (let i = 0; i < Math.round(frozen * 60); i++) frame = step(1 / 60);
  }

  let last = null;
  let first = true;
  const tick = (now) => {
    requestAnimationFrame(tick);
    if (lost || document.hidden) { last = null; return; }
    const elapsed = last === null ? 1000 / 60 : now - last;
    last = now;
    resize();
    const orbit = first ? input[INPUT.orbit] : 0;
    const throttle = controls.read(input, Math.min(elapsed / 1000, 0.1));
    input[INPUT.orbit] += orbit;
    if (frozen < 0) {
      stats.frames.push(elapsed);
      if (stats.frames.length > 120) stats.frames.shift();
      // The frame still runs while paused, so that a restart or a stage change applies.
      frame = step(state.paused ? 0 : Math.min(elapsed / 1000, 0.1));
    }
    renderer(frame);
    update(frame);
    sound.motor(frame.hud[HUD.speed] / 3.6, throttle, !state.paused);
    if (first) { $('[data-status]').hidden = true; first = false; }
  };
  requestAnimationFrame(tick);
  window.__crane = { stats, hud: () => Array.from(frame?.hud ?? []) };
}

try {
  start();
} catch (error) {
  console.error(error);
  fail('Não foi possível iniciar o jogo neste navegador.');
}
