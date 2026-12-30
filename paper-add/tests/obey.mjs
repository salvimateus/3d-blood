// Does the page obey? Stand, walk, turn left and right, turn back and stop, with real CDP key events and then
// with a stub controller at index 1 behind an idle virtual device at index 0.
// Usage: node tests/obey.mjs <page.html> <screenshot folder> [cdp port]. Start the test Chrome with --mute-audio.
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
const stats = () => evaluate('({ x: window.paperAdd.x, y: window.paperAdd.y, mode: window.paperAdd.mode, steps: window.paperAdd.steps })');
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${folder}/${name}.png`, Buffer.from(data, 'base64'));
};
const STUB = `
  window.__pad = { axes: [0, 0, 0, 0], buttons: Array(17).fill(0) };
  const virtual = { connected: true, index: 0, id: 'virtual', mapping: '', axes: [0, 0, 0, 0], buttons: [] };
  navigator.getGamepads = () => [virtual, {
    connected: true, index: 1, id: 'Xbox', mapping: 'standard', axes: window.__pad.axes,
    buttons: window.__pad.buttons.map((v) => ({ pressed: v > 0.5, value: v })),
    vibrationActuator: { playEffect: () => Promise.resolve() },
  }];`;

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });

const degrees = (a) => ((((a * 180) / Math.PI + 540) % 360) - 180);
let falls = 0;

// Holds an input for `seconds` and reports what the character did. Directions: 0 away from the camera, +90 left.
async function segment(label, seconds, wanted) {
  const points = [await stats()];
  const begun = Date.now();
  while (Date.now() - begun < seconds * 1000) {
    await sleep(100);
    points.push({ ...(await stats()), t: (Date.now() - begun) / 1000 });
  }
  const fell = points.some((p, i) => i > 0 && p.mode === 1 && points[i - 1].mode === 0);
  falls += fell;
  const travel = (from, to) => {
    const a = points.findIndex((p) => (p.t ?? 0) >= from);
    let b = points.findIndex((p) => (p.t ?? 0) >= to);
    if (b < 0) b = points.length - 1;
    const dx = points[b].x - points[a].x;
    const dy = points[b].y - points[a].y;
    return { speed: Math.hypot(dx, dy) / (points[b].t - (points[a].t ?? 0)), direction: degrees(Math.atan2(dy, dx)) };
  };
  const last = travel(seconds - 1.5, seconds);
  let text = `${label.padEnd(16)} speed at the end ${last.speed.toFixed(2)} m/s`;
  if (wanted !== undefined) {
    // The first instant from which the direction of the last half second stays within 20 degrees.
    let reached = null;
    for (let t = 0.6; t <= seconds; t += 0.2) {
      const error = Math.abs(((travel(t - 0.5, t).direction - wanted + 540) % 360) - 180);
      if (error < 20) reached ??= t;
      else reached = null;
    }
    text += `, direction ${last.direction.toFixed(0)}° (asked ${wanted}°), there after ${reached === null ? 'never' : `${reached.toFixed(1)} s`}`;
  }
  console.log(`${text}${fell ? ', FELL' : ''}`);
}

async function open() {
  await send('Page.navigate', { url: page });
  await sleep(150);
  await evaluate('new Promise((ok) => (function w() { if (window.paperAdd?.frames > 2) return ok(); setTimeout(w, 30); })())');
}

async function sequence(title, hold, release) {
  console.log(title);
  await open();
  await segment('stand 5 s', 5);
  await shot(`${title}-stand`);
  await hold('up');
  await segment('forward', 4, 0);
  await shot(`${title}-walk`);
  await release('up');
  await hold('left');
  await segment('turn left', 4, 90);
  await release('left');
  await hold('right');
  await segment('turn right 180', 4, -90);
  await release('right');
  await hold('down');
  await segment('turn right 90', 4, 180);
  await release('down');
  await hold('up');
  await segment('turn back 180', 4, 0);
  await release('up');
  await segment('stop', 4);
  await shot(`${title}-stop`);
}

const CODES = { up: 'KeyW', left: 'KeyA', right: 'KeyD', down: 'KeyS' };
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
await sequence('keyboard', (d) => key('keyDown', CODES[d]), (d) => key('keyUp', CODES[d]));
await key('keyDown', 'ShiftLeft');
await key('keyDown', 'KeyW');
await segment('Shift forward', 5, 0);
await key('keyUp', 'KeyW');
await key('keyUp', 'ShiftLeft');
await segment('stop after Shift', 4);

const AXES = { up: [0, -1], left: [-1, 0], right: [1, 0], down: [0, 1] };
await sequence('controller', (d) => evaluate(`window.__pad.axes[0] = ${AXES[d][0]}; window.__pad.axes[1] = ${AXES[d][1]};`),
  () => evaluate('window.__pad.axes[0] = 0; window.__pad.axes[1] = 0;'));
console.log(`falls in all segments: ${falls}`);
console.log(`hint: ${await evaluate("document.getElementById('hint').textContent")}`);
console.log(`notice: ${await evaluate("document.getElementById('notice').textContent")}`);
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close').catch(() => {});
socket.close();
