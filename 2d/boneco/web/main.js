// Feeds the Blood game at 30 steps a second, draws its links as textured quads over the layers, and reads the input.
const STEP = 1 / 30;
// The ground line of the course: x grows along it; steps and walls are vertical parts.
// After the beam: a ramp up, a flat, a long ramp down and the flat of the last bag.
const LEVEL = [-20, 3, -19.9, 0, -9, 0, -7, 0.2, -6, 0.2, -4.6, 0,
  4.4, 0, 7.4, 0.3, 9.4, 0.3, 13.4, 0, 19.9, 0, 20, 3];
const BEAM = [-3.6, -2.3, 1.22];
// Where the course ends.
const BOX_AT = 17.0;
// The hooks of the bags, as sim/src/game.blood has them.
const BAGS = [[1.9, 2.45], [-1.4, 2.45]];

const $ = (id) => document.getElementById(id);
const scene = $('scene');
const gl = scene.getContext('webgl2', { antialias: true, premultipliedAlpha: false });

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const floats = (text) => new Float32Array(bytes(text).buffer);

async function main() {
  const { instance } = await WebAssembly.instantiate(bytes(WASM), {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (from) => {
    const length = typeof from === 'number' ? from : from.length;
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    const view = () => new Float32Array(wasm.memory.buffer, pointer, length);
    view().set(typeof from === 'number' ? new Float32Array(length) : from);
    return { args: [pointer, length], view };
  };
  const body = alloc(floats(DATA.body));
  const clips = alloc(floats(DATA.clips));
  const frames = alloc(floats(DATA.frames));
  const ground = alloc(Float32Array.from(LEVEL));
  const handle = wasm.cr_game_new(...body.args, ...clips.args, ...frames.args, ...ground.args);
  if (DATA.policy) wasm.cr_game_policy(handle, ...alloc(floats(DATA.policy)).args);
  // A skill with no brain has no button and no line in the help.
  const jumps = Boolean(DATA.skills?.[DATA.names.indexOf('jump')]);
  if (DATA.policy) {
    document.getElementById('note').textContent = jumps ? 'O cérebro dele anda, corre, pula, soca, chuta e agacha.' : 'O cérebro dele anda, corre, soca, chuta e agacha.';
    if (!jumps) document.querySelector('[data-press="jump"]').hidden = true;
  }
  for (const [clip, text] of Object.entries(DATA.skills ?? {})) wasm.cr_game_skill(handle, Number(clip), ...alloc(floats(text)).args);
  const links = DATA.links.length;
  const input = alloc(13);
  const out = alloc(16 + links * 3 + 14 * 4 + 6);

  // ---- WebGL: one program for textured quads and polygons. ----
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec2 position; layout(location=1) in vec2 uv; layout(location=2) in vec4 tint;
    uniform vec2 size; out vec2 at; out vec4 colour;
    void main() { at = uv; colour = tint; gl_Position = vec4(position / size * 2.0 - 1.0, 0.0, 1.0); gl_Position.y = -gl_Position.y; }`));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec2 at; in vec4 colour; uniform sampler2D image; uniform int shadow; out vec4 pixel;
    void main() { vec4 t = texture(image, at); pixel = shadow == 1 ? vec4(colour.rgb, t.a * colour.a) : t * colour; }`));
  gl.linkProgram(program);
  gl.useProgram(program);
  const sizeAt = gl.getUniformLocation(program, 'size');
  const shadowAt = gl.getUniformLocation(program, 'shadow');
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  [[0, 2, 0], [1, 2, 2], [2, 4, 4]].forEach(([slot, count, offset]) => {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, count, gl.FLOAT, false, 32, offset * 4);
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const texture = (image, repeat) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const parts = robotParts();
  const props = propParts();
  for (const part of [...Object.values(parts), ...Object.values(props)]) part.texture = texture(part.image, false);
  const layers = { sky: texture(skyLayer(), true), far: texture(farLayer(), true), mid: texture(midLayer(), true),
    soil: texture(soilLayer(), true), top: texture(topLayer(), true) };
  gl.bindTexture(gl.TEXTURE_2D, layers.soil);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const white = canvas(4, 4);
  white.getContext('2d').fillStyle = '#fff';
  white.getContext('2d').fillRect(0, 0, 4, 4);
  layers.white = texture(white, false);

  const draw = (image, vertices, shadow = 0) => {
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.uniform1i(shadowAt, shadow);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 8);
  };
  const quad = (p, uv, tint) => [0, 1, 2, 0, 2, 3].flatMap((i) => [...p[i], ...uv[i], ...tint]);
  const WHOLE = [[0, 0], [1, 0], [1, 1], [0, 1]];

  // ---- Camera: meters to pixels. ----
  let width = 0;
  let height = 0;
  let scale = 100;
  let cameraX = 0;
  const screen = (x, z) => [width / 2 + (x - cameraX) * scale, height * 0.76 - z * scale];
  const worldAt = (px, py) => [(px - width / 2) / scale + cameraX, (height * 0.76 - py) / scale];

  // A sprite at the joint (x, z), turned by `angle`; `side` mirrors it, `squash` narrows it about `axis`.
  const place = (part, x, z, angle, side, tint, shadow, squash = 1, axis = x, lift = [0, 0]) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const corners = [[part.x0, part.z1], [part.x1, part.z1], [part.x1, part.z0], [part.x0, part.z0]].map(([lx, lz]) => {
      const wx = x + side * (c * lx - s * lz);
      return screen(axis + (wx - axis) * squash + lift[0], z + s * lx + c * lz + lift[1]);
    });
    draw(part.texture, quad(corners, WHOLE, tint), shadow);
  };

  const layer = (image, parallax, meters, base, high) => {
    const wide = meters * scale;
    const top = height * 0.76 - base * scale - high * scale;
    const bottom = height * 0.76 - base * scale;
    const u = (cameraX * parallax * scale) / wide;
    draw(image, quad([[0, top], [width, top], [width, bottom], [0, bottom]], [[u, 0], [u + width / wide, 0], [u + width / wide, 1], [u, 1]], [1, 1, 1, 1]));
  };

  const flat = (points, color) => quad(points.map(([x, z]) => screen(x, z)), WHOLE, color);

  function course(swings) {
    for (let i = 0; i + 3 < LEVEL.length; i += 2) {
      const [x0, z0, x1, z1] = LEVEL.slice(i, i + 4);
      if (x1 === x0) continue;
      const corners = [screen(x0, z0), screen(x1, z1), screen(x1, -3), screen(x0, -3)];
      const uv = [[x0 / 2, -z0 / 2], [x1 / 2, -z1 / 2], [x1 / 2, 1.5], [x0 / 2, 1.5]];
      draw(layers.soil, quad(corners, uv, [1, 1, 1, 1]));
      const shade = [screen(x0, z0 - 0.1), screen(x1, z1 - 0.1), screen(x1, z1 - 0.55), screen(x0, z0 - 0.55)];
      draw(layers.white, quad(shade, WHOLE, [0.08, 0.04, 0.05, 0.3]));
      const planks = [screen(x0, z0), screen(x1, z1), screen(x1, z1 - 0.14), screen(x0, z0 - 0.14)];
      draw(layers.top, quad(planks, [[x0 / 1.6, 0], [x1 / 1.6, 0], [x1 / 1.6, 1], [x0 / 1.6, 1]], [1, 1, 1, 1]));
    }
    // The low beam of the crouch, with its posts, and the frame of the bags.
    const [from, to, low] = BEAM;
    for (const x of [from, to - 0.12]) draw(layers.white, flat([[x, low + 0.25], [x + 0.12, low + 0.25], [x + 0.12, 0], [x, 0]], [0.16, 0.2, 0.3, 1]));
    draw(layers.white, flat([[from - 0.1, low + 0.26], [to + 0.1, low + 0.26], [to + 0.1, low], [from - 0.1, low]], [0.95, 0.45, 0.22, 1]));
    for (let x = from; x < to; x += 0.24) draw(layers.white, flat([[x + 0.08, low + 0.26], [x + 0.18, low + 0.26], [x + 0.1, low], [x, low]], [0.14, 0.12, 0.16, 1]));
    for (const [index, [x, z]] of BAGS.entries()) {
      draw(layers.white, flat([[x - 0.5, z + 0.16], [x + 0.5, z + 0.16], [x + 0.5, z + 0.06], [x - 0.5, z + 0.06]], [0.2, 0.26, 0.38, 1]));
      place(props.bag, x, z, swings[index], 1, [1, 1, 1, 1], 0);
    }
  }

  // Parts from back to front: [link name, sprite, far side].
  const at = (name) => DATA.links.indexOf(name);
  const ORDER = [['far upper arm', 'upperarm', 1], ['far forearm', 'forearm', 1], ['far thigh', 'thigh', 1], ['far shin', 'shin', 1],
    ['far foot', 'foot', 1], ['pelvis', 'pelvis', 0], ['torso', 'torso', 0], ['head', 'head', 0], ['near thigh', 'thigh', 0],
    ['near shin', 'shin', 0], ['near foot', 'foot', 0], ['near upper arm', 'upperarm', 0], ['near forearm', 'forearm', 0]];
  const JOINTS = { 'far thigh': 1, 'far shin': 1, 'far forearm': 1, 'near thigh': 1, 'near shin': 1, 'near forearm': 1, 'near upper arm': 1, 'far upper arm': 1 };

  // The shadow is drawn solid in its own picture and laid over the scene once, so that it has one tone.
  const shade = gl.createFramebuffer();
  const shadeTexture = gl.createTexture();
  let shadeSize = '';
  function wallShadow(state) {
    if (shadeSize !== `${width}x${height}`) {
      shadeSize = `${width}x${height}`;
      gl.bindTexture(gl.TEXTURE_2D, shadeTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shade);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadeTexture, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, shade);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    robot(state, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    draw(shadeTexture, quad([[0, 0], [width, 0], [width, height], [0, height]], [[0, 1], [1, 1], [1, 0], [0, 0]], [0.04, 0.05, 0.1, 0.24]), 1);
  }

  function robot(state, shadow) {
    const facing = state[1];
    // A change of side: the robot narrows to edge-on and opens to the other side.
    const squash = state[2] > 0 ? Math.cos(Math.PI * state[2]) : 1;
    const axis = state[13];
    for (const [name, part, far] of ORDER) {
      const i = at(name);
      const x = state[16 + i * 3];
      const z = state[17 + i * 3];
      const angle = state[18 + i * 3];
      const shift = far ? [0.035 * facing, 0.012] : [0, 0];
      const tint = shadow ? [0, 0, 0, 1] : far ? [0.6, 0.64, 0.78, 1] : [1, 1, 1, 1];
      const lift = shadow ? [shift[0] + 0.22, shift[1] - 0.04] : shift;
      place(parts[part], x, z, angle, facing, tint, shadow ? 1 : 0, squash, axis, lift);
      if (!shadow && JOINTS[name]) place(parts.joint, x, z, angle, facing, tint, 0, squash, axis, lift);
    }
  }

  // ---- Input. ----
  const keys = new Set();
  let move = 0;
  let run = false;
  let action = 0;
  let crouching = false;
  let motorsOff = false;
  let ball = null;
  let grab = null;
  let restart = false;
  let state = null;
  let muted = false;
  let audio = null;
  let time = 0;
  const skill = (name) => DATA.names.indexOf(name);

  const sound = (kind, strength) => {
    if (muted || !audio) return;
    const now = audio.currentTime;
    const gain = audio.createGain();
    gain.connect(audio.destination);
    const tone = audio.createOscillator();
    const [from, to, long, volume] = { step: [120, 55, 0.09, 0.2], hit: [190, 45, 0.22, 0.5], bounce: [420, 190, 0.1, 0.18], whoosh: [260, 640, 0.14, 0.07] }[kind];
    tone.type = kind === 'whoosh' ? 'sine' : 'triangle';
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + long);
    gain.gain.setValueAtTime(volume * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + long);
    tone.connect(gain);
    tone.start(now);
    tone.stop(now + long);
  };
  const gesture = () => {
    audio ??= new AudioContext();
    audio.resume();
  };

  const throwBall = (from) => {
    const root = state ? state[13] : 0;
    ball = from ?? [root + (Math.random() > 0.5 ? 3.4 : -3.4), 1.2 + Math.random()];
  };
  const press = (name) => {
    if (name === 'stop') { move = 0; run = false; motorsOff = false; }
    if (name === 'walk' || name === 'run') { motorsOff = false; move = state ? state[1] : 1; run = name === 'run'; }
    if (name === 'turn') { motorsOff = false; if (move) move = -move; else { move = -state[1]; setTimeout(() => { if (Math.abs(move) === 1) move = 0; }, 60); } }
    if (['jump', 'punch', 'kick'].includes(name)) { motorsOff = false; move = 0; action = skill(name); }
    if (name === 'motors') motorsOff = !motorsOff;
    if (name === 'ball') throwBall();
    if (name === 'restart') { restart = true; move = 0; motorsOff = false; }
  };
  for (const button of document.querySelectorAll('[data-press]')) {
    const name = button.dataset.press;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      gesture();
      if (name === 'crouch') { crouching = true; motorsOff = false; move = 0; button.setPointerCapture(e.pointerId); } else press(name);
    });
    for (const up of ['pointerup', 'pointercancel']) button.addEventListener(up, () => { if (name === 'crouch') crouching = false; });
    button.addEventListener('click', (e) => { if (e.detail === 0 && name !== 'crouch') press(name); });
  }
  $('mute').addEventListener('click', () => {
    muted = !muted;
    gesture();
    $('mute').textContent = muted ? 'Som desligado' : 'Som ligado';
  });
  const BINDINGS = { Space: 'jump', KeyJ: 'punch', KeyK: 'kick', KeyB: 'motors', KeyF: 'ball', KeyR: 'restart' };
  let hints = 'keyboard';
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.matches('button') && (e.code === 'Space' || e.code === 'Enter')) return;
    gesture();
    hint('keyboard');
    keys.add(e.code);
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'KeyM') $('mute').click();
    if (!e.repeat && BINDINGS[e.code]) press(BINDINGS[e.code]);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  const pointer = (e) => {
    const box = scene.getBoundingClientRect();
    return worldAt(((e.clientX - box.left) / box.width) * width, ((e.clientY - box.top) / box.height) * height);
  };
  scene.addEventListener('pointerdown', (e) => {
    gesture();
    hint(e.pointerType === 'touch' ? 'touch' : 'keyboard');
    const [x, z] = pointer(e);
    let near = false;
    for (let i = 0; state && i < links; i += 1) near ||= Math.hypot(state[16 + i * 3] - x, state[17 + i * 3] - z) < 0.32;
    if (near) {
      grab = [x, z];
      motorsOff = true;
      move = 0;
      scene.setPointerCapture(e.pointerId);
    } else {
      throwBall([x, Math.max(z, 0.3)]);
    }
  });
  scene.addEventListener('pointermove', (e) => { if (grab) grab = pointer(e); });
  for (const up of ['pointerup', 'pointercancel']) scene.addEventListener(up, () => { grab = null; });

  const HINTS = {
    keyboard: 'A D anda · Shift corre · Espaço pula · X (segure) agacha · J soco · K chute · B motores · F bola · arraste o robô · R reinicia',
    gamepad: 'Analógico anda · RT corre · A pula · LT (segure) agacha · X soco · Y chute · B motores · LB bola · View reinicia',
    touch: 'Toque nos botões · arraste o robô · toque no fundo para jogar uma bola',
  };
  if (DATA.policy && !jumps) for (const device of Object.keys(HINTS)) HINTS[device] = HINTS[device].replace(/ [^·]*pula ·/, '');
  function hint(device) {
    if (hints !== device || !$('hint').textContent) $('hint').textContent = HINTS[device];
    hints = device;
  }
  hint(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard');

  // The controller in use is the one whose values changed last: a virtual device can sit at index 0.
  const seen = new Map();
  let chosen = null;
  let before = [];
  let pad = { x: 0, run: false, crouch: false };
  function poll() {
    const list = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
    for (const p of list) {
      const values = [...p.axes, ...p.buttons.map((b) => b.value)];
      const old = seen.get(p.index);
      if (old && values.some((v, i) => Math.abs(v - old[i]) > 0.3)) chosen = p.index;
      seen.set(p.index, values);
    }
    const p = list.find((q) => q.index === chosen) ?? list.find((q) => q.mapping === 'standard') ?? list[0];
    pad = { x: 0, run: false, crouch: false };
    if (!p) { before = []; return; }
    const now = p.buttons.map((b) => b.pressed);
    const hit = (i) => now[i] && !before[i];
    const lx = p.axes[0] ?? 0;
    pad = { x: Math.abs(lx) > 0.25 ? Math.sign(lx) : 0, run: (p.buttons[7]?.value ?? 0) > 0.35, crouch: (p.buttons[6]?.value ?? 0) > 0.35 };
    if (pad.x || now.some(Boolean)) hint('gamepad');
    for (const [button, name] of [[0, 'jump'], [1, 'motors'], [2, 'punch'], [3, 'kick'], [4, 'ball'], [8, 'restart']]) if (hit(button)) press(name);
    before = now;
  }

  function step() {
    const held = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const direction = held || pad.x || move;
    const crouch = crouching || keys.has('KeyX') || pad.crouch;
    if ((held || pad.x || crouch) && motorsOff && !grab) motorsOff = false;
    const want = crouch ? skill('crouch') : action;
    input.view().set([direction, run || pad.run || keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0, want, crouch ? 1 : 0,
      motorsOff ? 1 : 0, grab?.[0] ?? 0, grab?.[1] ?? 0, grab ? 1 : 0, ball ? 1 : 0, ball?.[0] ?? 0, ball?.[1] ?? 0, 0, restart ? 1 : 0]);
    wasm.cr_game_step(handle, ...input.args, ...out.args);
    action = 0;
    ball = null;
    restart = false;
    const next = out.view().slice();
    const [steps, hit, bounce, whoosh] = next.slice(5, 9);
    if (steps) sound('step', steps);
    if (hit) sound('hit', hit);
    if (bounce) sound('bounce', bounce);
    if (whoosh) sound('whoosh', whoosh);
    $('motors').textContent = next[3] ? 'Ligar motores' : 'Desligar motores';
    return next;
  }

  let last = null;
  let rest = 0;
  let previous = null;
  const stats = { frames: 0, stepMs: 0, steps: 0 };
  window.paperCreature = stats;
  const frame = (stamp) => {
    requestAnimationFrame(frame);
    const seconds = last === null ? 0 : Math.min((stamp - last) / 1000, 0.1);
    last = stamp;
    time += seconds;
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.round(scene.clientWidth * ratio);
    const h = Math.round(scene.clientHeight * ratio);
    if (scene.width !== w || scene.height !== h) {
      scene.width = w;
      scene.height = h;
    }
    width = w;
    height = h;
    // Narrow screens keep at least 4 m in view.
    scale = Math.min(height / 3.9, width / 4);
    poll();
    rest += seconds;
    if (!state) state = previous = step();
    while (rest >= STEP) {
      rest -= STEP;
      previous = state;
      const begun = performance.now();
      state = step();
      stats.stepMs += performance.now() - begun;
      stats.steps += 1;
      Object.assign(stats, { x: state[13], z: state[17], cameraX: state[0], limp: state[3], clip: DATA.names[state[11]], facing: state[1] });
    }
    // Between two steps, everything that moves is blended.
    const u = rest / STEP;
    const shown = state.map((v, i) => (i === 1 || i === 2 || i === 9 || i === 10 || i === 11 ? v : previous[i] + (v - previous[i]) * u));
    cameraX = Math.max(-16, Math.min(16, shown[0]));
    gl.viewport(0, 0, width, height);
    gl.uniform2f(sizeAt, width, height);
    layer(layers.sky, 0, 40, -3, 3 + height * 0.76 / scale);
    layer(layers.far, 0.12, 11, -0.6, 4.1);
    layer(layers.mid, 0.45, 9, -0.35, 4.5);
    draw(layers.white, quad([[0, 0], [width, 0], [width, height], [0, height]], WHOLE, [0.95, 0.72, 0.55, 0.06]));
    wallShadow(shown);
    course(BAGS.map((_, b) => shown[16 + links * 3 + 56 + 3 * b]));
    const floor = shown[4];
    const above = Math.max(shown[17] - floor - 0.88, 0);
    place(props.shade, shown[13], floor + 0.02, 0, 1, [1, 1, 1, Math.max(0.2, 1 - above)], 0);
    robot(shown, false);
    for (let i = 0; i < 14; i += 1) {
      const k = 16 + links * 3 + i * 4;
      if (shown[k + 3] > 0 && state[k + 3] > 0 && previous[k + 3] > 0) place(props.ball, shown[k], shown[k + 1], shown[k + 2], 1, [1, 1, 1, shown[k + 3]], 0);
    }
    stats.frames += 1;
    $('loading').hidden = true;
  };
  document.addEventListener('visibilitychange', () => { last = null; rest = 0; });
  requestAnimationFrame(frame);
}

main().catch((error) => {
  $('loading').textContent = `Não foi possível abrir: ${error.message}`;
  throw error;
});
