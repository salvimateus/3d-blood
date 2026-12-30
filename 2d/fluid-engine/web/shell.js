// The page shell: input of mouse, keys, touch and controller, the worker, the HUD and the loop.
// A game gives GAME = { title, theme, tools, hints, hud, sound, decorate, keys, pad }.
const $ = (id) => document.getElementById(id);
const stage = $('stage');
const canvas = $('scene');
const overlay = $('over');
const renderer = createRenderer(canvas, overlay);
const sound = createSound();
const query = new URLSearchParams(location.search);
const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
const workerUrl = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));

const game = {
  meta: null, now: null, before: null, arrived: 0, interval: 1000 / 60, tool: 0, device: 'mouse',
  paused: false, fps: 60, brush: 0.28, memory: {},
};
window.FX = game;

const input = new Float32Array(32);
const keys = new Set();
const pointer = { x: 8, y: 4.5, down: false, erase: false, touches: 0 };
let pressed = 0;
let worker = null;
let dirty = false;

function start() {
  worker?.terminate();
  worker = new Worker(workerUrl);
  worker.onmessage = ({ data }) => {
    if (data.type === 'meta') {
      game.meta = data;
      data.gooSize = GAME.gooSize ?? 0.2;
      data.gooLevel = GAME.gooLevel ?? 0.75;
      renderer.setup(data, GAME.themes?.[GAME.level ?? 0] ?? GAME.theme);
      return;
    }
    game.before = game.now;
    game.now = data;
    const at = performance.now();
    if (game.arrived) game.interval = game.interval * 0.9 + Math.min(at - game.arrived, 100) * 0.1;
    game.arrived = at;
    if (data.sdf) renderer.terrain(data.sdf, data.material);
    dirty = true;
    GAME.sound(sound, data, game);
  };
  game.now = game.before = null;
  game.memory = {};
  $('banner').textContent = '';
  worker.postMessage({ type: 'start', bytes, level: GAME.level ?? Number(query.get('level') ?? 0), warm: Number(query.get('warm') ?? 0) });
  setPaused(false);
}

function setPaused(value) {
  game.paused = value;
  $('pause').setAttribute('aria-pressed', value);
  worker?.postMessage({ type: 'pause', paused: value });
}

function setTool(index) {
  const count = GAME.tools.length;
  if (!count) return;
  game.tool = ((index % count) + count) % count;
  [...$('tools').children].forEach((b, i) => b.setAttribute('aria-pressed', i === game.tool && !GAME.tools[i].action && !GAME.tools[i].run));
}

function setDevice(device) {
  if (game.device === device) return;
  game.device = device;
  showHint();
}
// The hint leaves after a few seconds, so that it does not cover the scene.
let hintTimer = 0;
const showHint = () => {
  $('hint').textContent = GAME.hints[game.device];
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { $('hint').textContent = ''; }, 9000);
};

GAME.tools.forEach((tool, i) => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = tool.name;
  b.addEventListener('click', () => {
    sound.start();
    if (tool.run) {
      // The other scene.
      GAME.level = 1 - GAME.level;
      b.textContent = GAME.level ? 'Casa' : 'Laboratório';
      start();
    } else if (tool.action) pressed |= tool.action;
    else setTool(i);
  });
  $('tools').append(b);
});
setTool(0);
showHint();

$('mute').addEventListener('click', () => { sound.start(); $('mute').setAttribute('aria-pressed', sound.toggle()); });
$('pause').addEventListener('click', () => setPaused(!game.paused));
$('restart').addEventListener('click', () => start());

// The pointer is kept in the frame of the picture, which a game may tilt.
function locate(event) {
  const box = overlay.getBoundingClientRect();
  pointer.x = ((event.clientX - box.left) / box.width) * (game.meta?.width ?? 16);
  pointer.y = (1 - (event.clientY - box.top) / box.height) * (game.meta?.height ?? 9);
  const tilt = game.tilt ?? 0;
  if (tilt) {
    const dx = pointer.x - 8;
    const dy = pointer.y - 4.5;
    pointer.x = 8 + Math.cos(tilt) * dx - Math.sin(tilt) * dy;
    pointer.y = 4.5 + Math.sin(tilt) * dx + Math.cos(tilt) * dy;
  }
}
overlay.addEventListener('pointerdown', (event) => {
  sound.start();
  setDevice(event.pointerType === 'touch' ? 'touch' : 'mouse');
  locate(event);
  overlay.setPointerCapture(event.pointerId);
  if (event.button === 2) pointer.erase = true;
  else {
    pointer.down = true;
    pressed |= 1024;
  }
});
overlay.addEventListener('pointermove', (event) => {
  locate(event);
  if (event.pointerType !== 'touch' && (event.movementX || event.movementY)) setDevice('mouse');
});
for (const type of ['pointerup', 'pointercancel']) {
  overlay.addEventListener(type, () => { pointer.down = false; pointer.erase = false; });
}
overlay.addEventListener('contextmenu', (event) => event.preventDefault());
overlay.addEventListener('wheel', (event) => {
  event.preventDefault();
  game.brush = Math.min(0.6, Math.max(0.1, game.brush - Math.sign(event.deltaY) * 0.04));
}, { passive: false });

addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  sound.start();
  setDevice('mouse');
  if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'KeyP' || event.code === 'Escape') setPaused(!game.paused);
  else if (event.code === 'KeyR') start();
  else if (event.code === 'KeyM') $('mute').click();
  else if (event.code.startsWith('Digit')) setTool(Number(event.code.slice(5)) - 1);
  else pressed |= GAME.keys[event.code] ?? 0;
});
addEventListener('keyup', (event) => keys.delete(event.code));
// A game may turn a controller button into a press of its own.
addEventListener('lunge', () => { pressed |= 2; });
addEventListener('blur', () => { keys.clear(); pointer.down = pointer.erase = false; });

// Controller: the one with activity, never only the first index.
let padIndex = -1;
let padButtons = 0;
const BUTTONS = { 0: 1, 1: 2, 2: 4, 3: 8, 4: 16, 5: 32, 12: 64, 13: 128, 14: 256, 15: 512 };
function radial(x, y) {
  const length = Math.hypot(x, y);
  if (length < 0.18) return [0, 0];
  const scaled = Math.min(1, (length - 0.18) / 0.8) / length;
  return [x * scaled, y * scaled];
}
function active(pad) {
  return pad.buttons.some((b) => b.pressed || b.value > 0.2) || pad.axes.some((a) => Math.abs(a) > 0.35);
}
let lastPadRestart = 0;
function readPad(dt) {
  const pads = [...(navigator.getGamepads?.() ?? [])].filter(Boolean);
  const busy = pads.find(active);
  if (busy) {
    padIndex = busy.index;
    setDevice('pad');
    sound.start();
  }
  const pad = pads.find((p) => p.index === padIndex);
  const out = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, held: 0 };
  if (!pad) return out;
  [out.lx, out.ly] = radial(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0));
  [out.rx, out.ry] = radial(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0));
  out.lt = pad.buttons[6]?.value ?? 0;
  out.rt = pad.buttons[7]?.value ?? 0;
  for (const [index, bit] of Object.entries(BUTTONS)) if (pad.buttons[index]?.pressed) out.held |= bit;
  const fresh = out.held & ~padButtons;
  padButtons = out.held;
  const menu = pad.buttons[9]?.pressed ?? false;
  if (menu && !game.padMenu) setPaused(!game.paused);
  game.padMenu = menu;
  if (fresh & 8 && performance.now() - lastPadRestart > 700) {
    lastPadRestart = performance.now();
    start();
  }
  pressed |= fresh & ~8;
  if (GAME.bumpers !== false && fresh & 16) setTool(game.tool - 1);
  if (GAME.bumpers !== false && fresh & 32) setTool(game.tool + 1);
  GAME.pad?.(out, fresh, pointer, dt, game);
  if (out.rt > 0.5 && !game.vibrating) pad.vibrationActuator?.playEffect?.('dual-rumble', { duration: 60, weakMagnitude: 0.15, strongMagnitude: 0.05 })?.catch?.(() => {});
  game.vibrating = out.rt > 0.5;
  return out;
}

function sendInput(dt) {
  const pad = readPad(dt);
  const axis = (positive, negative) => (positive.some((k) => keys.has(k)) ? 1 : 0) - (negative.some((k) => keys.has(k)) ? 1 : 0);
  input.fill(0);
  input[1] = pointer.x;
  input[2] = pointer.y;
  input[3] = pointer.down || pad.rt > 0.3 || pressed & 1024 ? 1 : 0;
  input[4] = pointer.erase || pad.lt > 0.3 ? 1 : 0;
  input[5] = game.tool;
  input[6] = axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) || pad.lx;
  input[7] = axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) || pad.ly;
  input[8] = pad.rx;
  input[9] = pad.ry;
  input[10] = pad.lt;
  input[11] = pad.rt;
  let held = pad.held;
  for (const [code, bit] of Object.entries(GAME.keys)) if (keys.has(code)) held |= bit;
  input[12] = held;
  input[14] = game.brush;
  input[15] = game.device === 'pad' ? 2 : game.device === 'touch' ? 1 : 0;
  GAME.input?.(input, game, keys);
  worker.postMessage({ type: 'input', input, pressed });
  pressed = 0;
}

function resize() {
  const box = stage.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 1920 / box.width);
  const width = Math.max(2, Math.round(box.width * ratio));
  const height = Math.max(2, Math.round(box.height * ratio));
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = overlay.width = width;
  canvas.height = overlay.height = height;
  renderer.resize();
}
new ResizeObserver(resize).observe(stage);
resize();

let previous = performance.now();
let hudAt = 0;
function frame(at) {
  const dt = Math.min(0.05, (at - previous) / 1000);
  previous = at;
  if (dt > 0) game.fps = game.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
  sendInput(dt);
  const { now, before, meta } = game;
  if (meta && now) {
    if (dirty) {
      renderer.state(now, before);
      dirty = false;
    }
    const alpha = game.paused ? 1 : Math.min(1, (performance.now() - game.arrived) / game.interval);
    renderer.draw(now, before, alpha, at / 1000, (g, state, time) => GAME.decorate(g, state, time, game, pointer), game.tilt ?? 0);
    if (at - hudAt > 160) {
      hudAt = at;
      $('hud').innerHTML = `<h1>${GAME.title}</h1>${GAME.hud(now, game)}<small>física ${now.stepTime.toFixed(1)} ms · ${Math.round(game.fps)} fps</small>`;
      $('banner').textContent = game.paused ? 'Pausa' : GAME.banner?.(now, game) ?? '';
    }
  }
  requestAnimationFrame(frame);
}

start();
requestAnimationFrame(frame);
