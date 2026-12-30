// How the page obeys: for each input held 5 s, the speed and the change of walking direction, in a headless Chrome.
// Usage: node tests/measure_control.mjs <page.html> [cdp port]
import { resolve } from 'node:path';

const page = `file://${resolve(process.argv[2])}`;
const port = Number(process.argv[3] ?? 9459);
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, fail) => {
  socket.onopen = ok;
  socket.onerror = fail;
});
let id = 0;
const waiting = new Map();
socket.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id) {
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  }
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

// Index 0 is a second, idle virtual device, as some systems have; the real controller is at index 1.
const STUB = `
  window.__pad = { axes: [0, 0, 0, 0], buttons: Array(17).fill(0) };
  const virtual = { connected: true, index: 0, id: 'virtual', mapping: '', axes: [0, 0, 0, 0], buttons: [] };
  navigator.getGamepads = () => [virtual, {
    connected: true, index: 1, id: 'Xbox', mapping: 'standard', axes: window.__pad.axes,
    buttons: window.__pad.buttons.map((v) => ({ pressed: v > 0.5, value: v })),
    vibrationActuator: { playEffect: () => Promise.resolve() },
  }];`;
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });

const sample = () => evaluate('({ x: window.paperAdd.x, y: window.paperAdd.y })');
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
const degrees = (a) => Math.round((((a * 180) / Math.PI + 540) % 360) - 180);

async function run(name, begin, end) {
  await send('Page.navigate', { url: page });
  await sleep(150);
  await evaluate('new Promise((ok) => (function w() { if (window.paperAdd?.frames > 2) return ok(); setTimeout(w, 30); })())');
  await begin();
  const points = [await sample()];
  for (let i = 0; i < 25; i += 1) {
    await sleep(200);
    points.push(await sample());
  }
  await end();
  const heading = (a, b) => Math.atan2(points[b].y - points[a].y, points[b].x - points[a].x);
  let path = 0;
  for (let i = 1; i < points.length; i += 1) path += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  const last = points.length - 1;
  // Directions in the world: 0 is away from the camera at the start, positive is to the left.
  console.log(`${name.padEnd(22)} speed ${(path / 5).toFixed(2)} m/s   direction first second ${String(degrees(heading(0, 5))).padStart(4)}°   last second ${String(degrees(heading(last - 5, last))).padStart(4)}°`);
}

const none = async () => {};
await run('no input', none, none);
for (const code of ['KeyW', 'KeyA', 'KeyD', 'KeyS']) await run(`key ${code.slice(3)}`, () => key('keyDown', code), () => key('keyUp', code));
const directions = [['up', 0, -1], ['up-left', -0.7, -0.7], ['left', -1, 0], ['down-left', -0.7, 0.7], ['down', 0, 1], ['down-right', 0.7, 0.7], ['right', 1, 0], ['up-right', 0.7, -0.7]];
for (const [name, x, y] of directions) {
  await run(`stick ${name}`, () => evaluate(`window.__pad.axes[0] = ${x}; window.__pad.axes[1] = ${y};`), none);
}
await send('Page.close').catch(() => {});
socket.close();
