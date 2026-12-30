// Drives the page in a headless Chrome over CDP with a stub controller, the keyboard, the mouse and touch.
// Usage: node tests/browser_check.mjs <page.html> <screenshot folder> [cdp port]
// Chrome must already run with that port. No real controller is used.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const page = `file://${resolve(process.argv[2])}`;
const folder = resolve(process.argv[3]);
const port = Number(process.argv[4] ?? 9459);
mkdirSync(folder, { recursive: true });

const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, fail) => {
  socket.onopen = ok;
  socket.onerror = fail;
});
let id = 0;
const waiting = new Map();
const messages = [];
socket.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id) {
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
    return;
  }
  if (m.method === 'Runtime.consoleAPICalled') messages.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  if (m.method === 'Runtime.exceptionThrown') messages.push(`exception: ${m.params.exceptionDetails.exception?.description}`);
  if (m.method === 'Log.entryAdded') messages.push(`${m.params.entry.level}: ${m.params.entry.text}`);
};
const send = (method, params = {}) => new Promise((ok, fail) => {
  const n = ++id;
  const timer = setTimeout(() => fail(new Error(`timeout ${method}`)), 30000);
  waiting.set(n, (m) => {
    clearTimeout(timer);
    m.error ? fail(new Error(`${method}: ${m.error.message}`)) : ok(m.result);
  });
  socket.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const stats = () => evaluate('({...window.paperAdd})');
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${folder}/${name}.png`, Buffer.from(data, 'base64'));
};

// A controller with the standard mapping that the script moves through window.__pad.
const STUB = `
  window.__pad = { axes: [0, 0, 0, 0], buttons: Array(17).fill(0), rumbles: 0, connected: false };
  navigator.getGamepads = () => window.__pad.connected ? [{
    connected: true, mapping: 'standard', axes: window.__pad.axes,
    buttons: window.__pad.buttons.map((v) => ({ pressed: v > 0.5, value: v })),
    vibrationActuator: { playEffect: () => { window.__pad.rumbles += 1; return Promise.resolve(); } },
  }] : [null];`;

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
const load = async (width, height, scale, mobile, query = '') => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  const begun = Date.now();
  await send('Page.navigate', { url: page + query });
  await sleep(100);
  await evaluate('new Promise((ok) => { const t = performance.now(); (function w() { if (window.paperAdd?.frames > 2 || performance.now() - t > 30000) return ok(); setTimeout(w, 30); })(); })');
  return Date.now() - begun;
};

const results = {};
results.loadMs = await load(1920, 1080, 1, false);
results.renderer = await evaluate("(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); })()");

const pad = (change) => evaluate(`(() => { window.__pad.connected = true; ${change} })()`);
const press = async (button) => {
  await pad(`window.__pad.buttons[${button}] = 1;`);
  await sleep(120);
  await pad(`window.__pad.buttons[${button}] = 0;`);
};
await pad("window.dispatchEvent(new Event('gamepadconnected'));");
await sleep(1500);
const before = await stats();
await pad('window.__pad.axes[1] = -1;');
await sleep(3000);
const walked = await stats();
results.stickMoves = +Math.hypot(walked.x - before.x, walked.y - before.y).toFixed(2);
await shot('walk-pad');
await pad('window.__pad.buttons[7] = 1;');
await sleep(2500);
results.runSpeed = +(await stats()).speed.toFixed(2);
await shot('run-pad');
await pad('window.__pad.buttons[7] = 0; window.__pad.axes[1] = 0;');
await sleep(2500);
const seen = async (milliseconds) => {
  const clips = new Set();
  const modes = new Set();
  let low = 10;
  for (let t = 0; t < milliseconds; t += 100) {
    const s = await stats();
    clips.add(s.clip);
    modes.add(s.mode);
    low = Math.min(low, s.height);
    await sleep(100);
  }
  return { clips: [...clips], modes: [...modes], low: +low.toFixed(2) };
};
for (const [button, name] of [[0, 'jumpA'], [2, 'stuntX'], [3, 'stuntY']]) {
  await press(button);
  await sleep(500);
  await shot(name);
  results[name] = await seen(2500);
}
await press(1);
await sleep(900);
await shot('limp-B');
results.limpB = await seen(5000);
await shot('after-getup');
await press(4);
await sleep(350);
await shot('ball-LB');
await sleep(1500);
const yawBefore = await evaluate('window.__pad.rumbles');
await pad('window.__pad.axes[2] = 1;');
await sleep(700);
await pad('window.__pad.axes[2] = 0;');
await sleep(300);
await shot('camera-right-stick');
results.rumbles = yawBefore;
results.hint = await evaluate("document.getElementById('hint').textContent");
await press(9);
await sleep(200);
results.menuPauses = await evaluate("!document.getElementById('paused').hidden");
await press(9);
await pad('window.__pad.connected = false;');

// Keyboard and mouse.
const key = async (code, type) => send('Input.dispatchKeyEvent', { type, code, key: code });
const k0 = await stats();
await key('KeyW', 'keyDown');
await sleep(2500);
await key('KeyW', 'keyUp');
const k1 = await stats();
results.keyboardMoves = +Math.hypot(k1.x - k0.x, k1.y - k0.y).toFixed(2);
for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 960, y: 520, button: 'left', clickCount: 1 });
await sleep(250);
await shot('ball-click');

// Record with the D-pad, replay, export and read the files back.
await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: `${folder}/downloads` });
await pad('window.__pad.connected = true;');
await sleep(200);
await press(12);
await pad('window.__pad.axes[1] = -1;');
await sleep(2500);
await press(0);
await sleep(1500);
await pad('window.__pad.axes[1] = 0;');
const recordedEnd = await stats();
await press(12);
await sleep(200);
results.recordedSeconds = await evaluate('window.paperAddTake()?.duration');
await press(13);
let replayed = null;
for (let i = 0; i < 100; i += 1) {
  await sleep(80);
  const s = await stats();
  if (s.film !== 'replay') break;
  replayed = s;
  if (i === 30) await shot('replay');
}
results.replayEnd = replayed && +Math.hypot(replayed.x - recordedEnd.x, replayed.y - recordedEnd.y).toFixed(2);
await press(14);
await pad('window.__pad.axes[0] = 1;');
await sleep(900);
await pad('window.__pad.axes[0] = 0;');
await shot('free-camera');
await press(14);
await evaluate("document.getElementById('fps').value = '60'");
await press(15);
await sleep(2500);
results.badge = await evaluate("document.getElementById('badge').textContent");
await pad('window.__pad.connected = false;');

// Frame rate over five seconds of walking.
await key('KeyW', 'keyDown');
const a = await stats();
await sleep(5000);
const b = await stats();
await key('KeyW', 'keyUp');
results.fps = +((b.frames - a.frames) / (b.seconds - a.seconds)).toFixed(1);
results.stepMs = +((b.stepMs - a.stepMs) / (b.steps - a.steps)).toFixed(2);

// Small touch screen.
await load(320, 568, 2, true);
await sleep(1500);
await shot('mobile-320');
const box = await evaluate("(() => { const r = document.getElementById('stick').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
const t0 = await stats();
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box[0], y: box[1] }] });
await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box[0], y: box[1] - 40 }] });
await sleep(2500);
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const t1 = await stats();
results.touchStickMoves = +Math.hypot(t1.x - t0.x, t1.y - t0.y).toFixed(2);

// Fixed time and camera angles.
for (const yaw of [0, 90, 180, 270]) {
  await load(1280, 720, 1, false, `?t=1&yaw=${yaw}`);
  await shot(`angle-${yaw}`);
}

results.console = messages;
console.log(JSON.stringify(results));
await send('Page.close').catch(() => {});
socket.close();
