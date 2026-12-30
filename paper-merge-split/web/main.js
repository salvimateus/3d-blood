// The bridge: loads the WASM, forwards input and time, and hands the buffers to the renderer.
const STAGES = [
  ['Castelo de areia', 'Empurre areia para dentro do molde azul.'],
  ['Cada doce no seu buraco', 'Empurre cada cor para o buraco da bandeira da mesma cor.'],
  ['Antes da maré', 'Libere o caminho verde antes que a água chegue.'],
  ['Modo livre', 'Brinque: despeje, buzine e empurre.'],
  ['Laboratório', 'Impacto em alta velocidade, sem gravidade. Compare os métodos.'],
];
const METHODS = ['Fusão e divisão (artigo)', 'Penalidade', 'PBD (posições)'];
const SCENES = ['Bola contra parede fina', 'Dois grupos de frente', 'Fratura: bola pesada', 'Dois sólidos de frente'];
const HINTS = {
  keys: 'WASD dirige · arraste gira a câmera · E/Q lâmina · Espaço buzina · X despeja · B freia',
  pad: 'Analógico esq. dirige · dir. câmera · RT/LT lâmina · A buzina · X despeja · B freia · Menu pausa',
  touch: 'Arraste à esquerda para dirigir e à direita para girar a câmera',
};

const LAB_HINTS = {
  keys: 'Espaço lança de novo · C compara o método · arraste gira a câmera',
  pad: 'A lança de novo · View compara o método · analógico dir. câmera',
  touch: 'Arraste para girar a câmera',
};

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const status = $('status');

function fail(message) {
  status.hidden = false;
  status.textContent = message;
}

const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(Number(query.get(name))) ? Number(query.get(name)) : fallback);
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
wasm.__wasm_call_ctors?.();

const reserve = (length, width = 4) => [wasm.blood_alloc(length * width, 16) >>> 0, length];
const floats = ([pointer, length]) => new Float32Array(wasm.memory.buffer, pointer, length);

const sizesAt = reserve(12);
wasm.grains_sizes(...sizesAt);
const sizes = Array.from(new Uint32Array(wasm.memory.buffer, sizesAt[0], 12));
const [CAPACITY, INPUTS, UNIFORMS, PART, DRAWS, PUFFS, HUD, TRACK_SIDE, MESHES, , SURFACE_SIDE] = sizes;

const meshes = [];
for (let id = 0; id < MESHES; id++) {
  const length = wasm.grains_mesh(id, ...reserve(0));
  const at = reserve(length);
  wasm.grains_mesh(id, ...at);
  meshes.push(floats(at).slice());
}

const buffers = {
  input: reserve(INPUTS),
  uniforms: reserve(UNIFORMS),
  parts: reserve(CAPACITY * PART),
  draws: reserve(DRAWS),
  puffs: reserve(PUFFS),
  tracks: reserve(TRACK_SIDE * TRACK_SIDE, 1),
  hud: reserve(HUD),
  surface: reserve(SURFACE_SIDE * SURFACE_SIDE),
};
const handle = wasm.grains_new();

let renderer;
try {
  renderer = createRenderer(canvas, meshes, SURFACE_SIDE);
} catch (error) {
  fail(`Não foi possível preparar os gráficos: ${error.message}`);
  throw error;
}
if (!renderer) fail('Seu navegador não tem WebGL2.');

const sound = createSound();
window.sound = sound;
const game = {
  stage: Math.min(4, Math.max(0, number('stage', 0))),
  method: Math.min(2, Math.max(0, number('method', 0))),
  scene: Math.min(3, Math.max(0, number('scene', 0))),
  speed: number('speed', 12),
  slow: number('slow', 1),
  grains: Math.max(0, number('grains', 0)),
  paused: false,
  device: matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys',
  zoom: 0,
  dragX: 0,
  dragY: 0,
  pulse: { horn: false, pour: false },
  // Scripted input, for the automated checks.
  script: {},
  hud: new Float32Array(36),
  stats: { physics: 0, frames: [], render: 0 },
};
window.game = game;
// Scripted play: runs fixed frames without drawing, much faster than real time.
game.run = (frames) => {
  for (let i = 0; i < frames; i++) step(1 / 60 + 1e-6, i * 17);
};

function load(stage) {
  game.stage = stage;
  game.paused = false;
  wasm.grains_load(handle, stage, stage === 3 ? game.grains : 0);
  if (query.get('sleep') === '0' && stage !== 4) wasm.grains_sleep(handle, 0);
  if (stage === 4) syncLab();
  $('title').textContent = STAGES[stage][0];
  $('goal').textContent = STAGES[stage][1];
  $('lab').hidden = stage !== 4;
  $('end').hidden = true;
  document.querySelectorAll('#stages button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.stage) === stage)));
  refresh();
}

function syncLab() {
  $('scene').textContent = SCENES[game.scene];
  $('speed').value = String(game.speed);
  $('slow').setAttribute('aria-pressed', String(game.slow > 0));
}

function refresh() {
  document.querySelectorAll('.method').forEach((b) => (b.textContent = `Método: ${METHODS[game.method]}`));
  document.querySelectorAll('.method').forEach((b) => b.setAttribute('aria-label', `Comparar método. Atual: ${METHODS[game.method]}`));
  $('pause').setAttribute('aria-pressed', String(game.paused));
  $('menu').hidden = !game.paused;
  document.querySelectorAll('.sound').forEach((b) => (b.textContent = sound.muted ? 'Som desligado' : 'Som ligado'));
  $('hint').textContent = (game.stage === 4 ? LAB_HINTS : HINTS)[game.device];
  $('touch').hidden = game.device !== 'touch' || game.stage === 4;
}

const actions = {
  method() { game.method = (game.method + 1) % 3; },
  pause() { game.paused = !game.paused; },
  restart() { load(game.stage); },
  sound() { sound.mute(!sound.muted); },
  scene() { game.scene = (game.scene + 1) % 4; syncLab(); },
  slow() { game.slow = game.slow ? 0 : 1; syncLab(); },
  launch() { load(4); },
  next() { load((game.stage + 1) % 5); },
  previous() { load((game.stage + 4) % 5); },
};
function act(name) {
  actions[name]();
  refresh();
}

document.querySelectorAll('[data-action]').forEach((b) => b.addEventListener('click', () => {
  sound.start();
  act(b.dataset.action);
  b.blur();
}));
document.querySelectorAll('#stages button').forEach((b) => b.addEventListener('click', () => {
  sound.start();
  load(Number(b.dataset.stage));
  b.blur();
}));
$('speed').addEventListener('change', (e) => { game.speed = Number(e.target.value); e.target.blur(); });

// Keyboard and mouse.
const keys = new Set();
const useDevice = (device) => {
  if (game.device === device) return;
  game.device = device;
  refresh();
};
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
  sound.start();
  useDevice('keys');
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); game.pulse.horn = true; if (game.stage === 4) act('launch'); }
  if (e.code === 'KeyX') game.pulse.pour = true;
  if (e.code === 'KeyC') act('method');
  if (e.code === 'KeyM') act('sound');
  if (e.code === 'KeyY' || e.code === 'KeyR') act('restart');
  if (e.code === 'Escape' || e.code === 'KeyP') act('pause');
  if (/^Digit[1-5]$/.test(e.code)) load(Number(e.code.slice(5)) - 1);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const pointers = new Map();
const stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
canvas.addEventListener('pointerdown', (e) => {
  sound.start();
  useDevice(e.pointerType === 'touch' ? 'touch' : 'keys');
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'touch' && stick.id === null && e.clientX < innerWidth * 0.45 && game.stage !== 4) {
    Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  if (e.pointerId === stick.id) {
    stick.x = Math.max(-1, Math.min(1, (e.clientX - stick.ox) / 55));
    stick.y = Math.max(-1, Math.min(1, (e.clientY - stick.oy) / 55));
  } else {
    const fingers = [...pointers.keys()].filter((id) => id !== stick.id);
    if (fingers.length === 2) {
      const other = pointers.get(fingers.find((id) => id !== e.pointerId));
      const before = Math.hypot(p.x - other.x, p.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (after > 0) game.zoom += before / after - 1;
    } else {
      game.dragX += (e.clientX - p.x) * 0.006;
      game.dragY += (e.clientY - p.y) * 0.004;
    }
  }
  p.x = e.clientX;
  p.y = e.clientY;
});
const release = (e) => {
  pointers.delete(e.pointerId);
  if (e.pointerId === stick.id) Object.assign(stick, { id: null, x: 0, y: 0 });
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  game.zoom += Math.sign(e.deltaY) * 0.08;
}, { passive: false });

const held = new Set();
document.querySelectorAll('[data-hold]').forEach((b) => {
  b.addEventListener('pointerdown', (e) => {
    sound.start();
    b.setPointerCapture(e.pointerId);
    held.add(b.dataset.hold);
    if (b.dataset.hold === 'horn') game.pulse.horn = true;
    if (b.dataset.hold === 'pour') game.pulse.pour = true;
  });
  for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => held.delete(b.dataset.hold));
});

// Gamepad, standard mapping.
let buttonsBefore = [];
const dead = (x, y) => {
  const length = Math.hypot(x, y);
  if (length < 0.16) return [0, 0];
  const scale = Math.min(1, (length - 0.16) / 0.8) / length;
  return [x * scale, y * scale];
};
// A system can list virtual devices at any index. The controller in use is the last one that the player moved.
// A change counts, not a size, because a device can rest away from zero.
const padRest = new Map();
let chosenPad = null;
function activePad() {
  const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
  for (const index of padRest.keys()) {
    if (pads.some((p) => p.index === index)) continue;
    padRest.delete(index);
    if (chosenPad === index) chosenPad = null;
  }
  for (const pad of pads) {
    const values = [...pad.axes, ...pad.buttons.map((b) => b.value)];
    const before = padRest.get(pad.index);
    if (before && !values.some((v, i) => Math.abs(v - before[i]) > 0.3)) continue;
    if (before) chosenPad = pad.index;
    padRest.set(pad.index, values);
  }
  return pads.find((p) => p.index === chosenPad) ?? pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
}

// The standard layout. Xbox controllers on Linux can come without the mapping.
function currentPad() {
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
}

function readPad() {
  const pad = currentPad();
  if (!pad) return null;
  const value = (i) => pad.buttons[i]?.value ?? 0;
  const down = pad.buttons.map((b) => b.pressed);
  const pressed = (i) => down[i] && !buttonsBefore[i];
  const [lx, ly] = dead(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
  const [rx, ry] = dead(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
  if (lx || ly || rx || ry || down.some(Boolean)) {
    useDevice('pad');
    if (down.some(Boolean)) sound.start();
  }
  if (pressed(9)) act('pause');
  if (pressed(3)) act('restart');
  if (pressed(8)) act('method');
  if (pressed(5) || (game.paused && (pressed(15) || pressed(13)))) act('next');
  if (pressed(4) || (game.paused && (pressed(14) || pressed(12)))) act('previous');
  if (pressed(0)) {
    game.pulse.horn = true;
    if (game.stage === 4) act('launch');
  }
  if (pressed(2)) game.pulse.pour = true;
  buttonsBefore = down;
  return { pad, lx, ly, rx, ry, horn: down[0], brake: down[1], pour: down[2], lt: value(6), rt: value(7) };
}

function rumble(pad, strong, weak, duration) {
  pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch(() => {});
}

function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 1.5);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

const axis = (positive, negative) => (positive.some((k) => keys.has(k)) ? 1 : 0) - (negative.some((k) => keys.has(k)) ? 1 : 0);
let rumbleWait = 0;
let lastPanel = 0;

function step(dt, now) {
  const pad = readPad();
  const s = game.script;
  const input = floats(buffers.input);
  const throttle = s.throttle ?? (axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) || (pad ? -pad.ly : 0) || -stick.y);
  const steer = s.steer ?? (axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) || (pad ? pad.lx : 0) || stick.x);
  input[0] = dt;
  input[1] = canvas.width / canvas.height;
  input[2] = steer;
  input[3] = throttle;
  input[4] = s.camX ?? (pad ? pad.rx : 0);
  input[5] = pad ? pad.ry : 0;
  input[6] = s.rt ?? Math.max(pad?.rt ?? 0, keys.has('KeyE') || held.has('up') ? 1 : 0);
  input[7] = s.lt ?? Math.max(pad?.lt ?? 0, keys.has('KeyQ') || held.has('down') ? 1 : 0);
  input[8] = (s.horn ?? (game.pulse.horn || keys.has('Space') || held.has('horn') || pad?.horn)) ? 1 : 0;
  input[9] = (s.pour ?? (game.pulse.pour || keys.has('KeyX') || held.has('pour') || pad?.pour)) ? 1 : 0;
  input[10] = (s.brake ?? (keys.has('KeyB') || held.has('brake') || pad?.brake)) ? 1 : 0;
  input[11] = game.method;
  input[12] = game.paused || document.hidden ? 1 : 0;
  input[13] = reducedQuery.matches ? 1 : 0;
  input[14] = game.zoom;
  input[15] = game.dragX;
  input[16] = game.dragY;
  input[17] = game.scene;
  input[18] = game.speed;
  input[19] = game.slow;
  game.zoom = 0;
  game.dragX = 0;
  game.dragY = 0;

  const began = performance.now();
  wasm.grains_frame(handle, ...buffers.input, ...buffers.uniforms, ...buffers.parts, ...buffers.draws, ...buffers.puffs, ...buffers.tracks, ...buffers.hud, ...buffers.surface);
  game.stats.physics = game.stats.physics * 0.95 + (performance.now() - began) * 0.05;

  const hud = floats(buffers.hud);
  game.hud.set(hud);
  // A press lasts until a physics tick has seen it.
  if (!game.paused) game.pulse.horn = game.pulse.pour = false;

  sound.frame({
    flow: game.paused ? 0 : hud[24], speed: hud[23], load: hud[22], driving: !game.paused && game.stage !== 4,
    horn: hud[18] > 0, splashes: hud[19], poured: hud[20], won: hud[21] === 1, lost: hud[21] === 2,
  });
  if (pad) {
    rumbleWait -= dt;
    if (hud[18] > 0) rumble(pad.pad, 0.9, 0.6, 220);
    else if (rumbleWait <= 0 && !game.paused && (hud[22] > 0.1 || hud[19] > 0)) {
      rumbleWait = 0.12;
      rumble(pad.pad, hud[22] * hud[23] * 0.7, Math.min(0.5, hud[24] / 600), 130);
    }
  }
  if (hud[21] > 0) {
    $('end').hidden = false;
    $('end-text').textContent = hud[21] === 1 ? 'Fase concluída!' : 'A maré chegou.';
  }
  if (now - lastPanel > 150) {
    lastPanel = now;
    panel(hud);
  }
}

function panel(hud) {
  const stage = game.stage;
  let text = '';
  if (stage === 0) text = `Areia no molde: ${hud[2]} / ${hud[3]}`;
  else if (stage === 1) text = `Vermelho ${hud[13]}/${hud[3] / 3} · Azul ${hud[14]}/${hud[3] / 3} · Verde ${hud[15]}/${hud[3] / 3}`;
  else if (stage === 2) text = `Grãos no caminho: ${hud[2]} (máximo ${hud[3]}) · ${Math.ceil(hud[4])} s`;
  else if (stage === 3) text = `Grãos: ${hud[6]} · acordados: ${hud[7]}`;
  $('progress').textContent = text;
  $('note').hidden = !(hud[35] > 0);
  if (stage === 4) {
    $('overlap').textContent = `${(hud[13] * 100).toFixed(1)}%`;
    $('crossed').textContent = String(hud[14]);
    $('momentum').textContent = `${(hud[15] * 100).toFixed(3)}%`;
    $('energy').textContent = `${(hud[16] * 100).toFixed(0)}%`;
    $('broken').textContent = hud[33] > 0 ? `${hud[32]} de ${hud[33]}` : 'sem quebra';
    $('spike').textContent = `${hud[34].toFixed(1)}×`;
  }
  const frames = game.stats.frames;
  if (query.has('fps') && frames.length) {
    const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
    $('fps').hidden = false;
    $('fps').textContent = `${(1000 / mean).toFixed(0)} fps · física ${game.stats.physics.toFixed(1)} ms · ${hud[6]} grãos`;
  }
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (renderer.gl.isContextLost()) return;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 1 / 60);
  if (last) {
    game.stats.frames.push(now - last);
    if (game.stats.frames.length > 120) game.stats.frames.shift();
  }
  last = now;
  resize();
  step(game.frozen ? 0 : dt, now);
  draw();
}

function draw() {
  const hud = game.hud;
  renderer.draw({
    uniforms: floats(buffers.uniforms),
    grains: floats(buffers.parts),
    grainCount: hud[8],
    draws: floats(buffers.draws),
    drawCount: hud[9],
    puffs: floats(buffers.puffs),
    puffCount: hud[10],
    tracks: hud[11] ? new Uint8Array(wasm.memory.buffer, buffers.tracks[0], buffers.tracks[1]) : null,
    surface: floats(buffers.surface),
    stage: game.stage,
  });
}

canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('Os gráficos pararam. Recarregue a página.'); });

if (renderer) {
  load(game.stage);
  resize();
  if (query.has('yaw')) game.dragX = (-number('yaw', 0) * Math.PI) / 180;
  // ?t=SECONDS runs that long at a fixed step and freezes, for repeatable screenshots.
  if (query.has('t')) {
    for (let i = 0, n = Math.round(number('t', 0) * 60); i < n; i++) step(1 / 60 + 1e-6, i * 17);
    game.frozen = true;
  }
  status.hidden = true;
  requestAnimationFrame(loop);
}
