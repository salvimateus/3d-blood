// The page loop: read the input, ask the simulation for a frame, draw the last one received.
/* global THEME, WORKER, createHost, createRenderer, createInput, createSound */

const canvas = document.querySelector('canvas');
const sound = createSound();
const hint = document.querySelector('#hint');
const stats = document.querySelector('#stats');
const pauseBox = document.querySelector('#pause');
let hintTimer = 0;
// The hint leaves after a while, and comes back when the player changes the device.
const showHint = (d) => {
  hint.textContent = THEME.hints[d];
  hint.classList.remove('gone');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => hint.classList.add('gone'), 9000);
  document.body.dataset.device = ['mouse', 'pad', 'touch'][d];
};

let renderer;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  document.body.textContent = `Não foi possível iniciar o desenho: ${error.message}`;
  throw error;
}
const input = createInput(canvas, { onDevice: showHint, onFirst: () => sound.start() });
showHint(input.state.device);
THEME.start?.({ sound, input });

let host;
let busy = true;
let latest = null;
let fresh = false;
let paused = false;
const perf = { ms: 0, fps: 60, frames: 0, worst: 0 };

function receive(message) {
  if (message.type === 'ready') { busy = false; return; }
  latest = message;
  fresh = true;
  busy = false;
  perf.ms += (message.ms - perf.ms) * 0.08;
  perf.worst = Math.max(perf.worst * 0.995, message.ms);
  sound.play(message.events);
  THEME.frame?.(message.hud, { sound, input, events: message.events, device: input.state.device });
}

try {
  const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
  const worker = new Worker(url);
  worker.onmessage = (e) => receive(e.data);
  worker.onerror = (e) => { console.error('worker', e.message); };
  host = (m) => worker.postMessage(m);
} catch {
  const direct = createHost(receive);
  host = (m) => direct(m);
}
host({ type: 'init', level: Number(new URLSearchParams(location.search).get('level') ?? THEME.level ?? 0) });

function togglePause(value = !paused) {
  paused = value;
  pauseBox.hidden = !paused;
}
document.querySelector('#mute').addEventListener('click', (e) => {
  sound.start();
  const muted = sound.toggle();
  e.currentTarget.setAttribute('aria-pressed', String(muted));
  e.currentTarget.textContent = muted ? 'Som desligado' : 'Som ligado';
  e.currentTarget.blur();
});
pauseBox.querySelector('button').addEventListener('click', () => togglePause(false));
document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });

let previous = performance.now();
let pending = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  if (dt > 0) perf.fps += (1 / dt - perf.fps) * 0.05;
  renderer.resize();
  const record = input.read(0, canvas.width / canvas.height);
  THEME.input?.(record);
  if (input.state.hit & 64) { togglePause(); input.state.hit &= ~64; record[11] &= ~64; }
  if (paused) { input.consume(); pending = 0; } else {
    pending = Math.min(0.1, pending + dt);
    if (!busy) {
      record[0] = pending;
      record[11] = input.state.hit;
      busy = true;
      pending = 0;
      input.consume();
      host({ type: 'frame', input: record });
    }
  }
  if (latest) {
    renderer.render(latest, fresh);
    fresh = false;
    if (++perf.frames % 20 === 0) stats.textContent = `${THEME.stats(latest.hud)} · física ${perf.ms.toFixed(1)} ms · ${perf.fps.toFixed(0)} fps`;
  }
}
requestAnimationFrame(tick);
// For the scripted checks.
window.__solid = { perf, get frame() { return latest; }, input };
