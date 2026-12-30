// The run control on the page, with real CDP keys and then with a stub controller behind an idle virtual device:
// walk to jog and back, stop from a jog, turns of 90 and 180 degrees in a jog, and a zigzag with the control on
// and off. Usage: node tests/jog.mjs <page.html> <screenshot folder> [cdp port]. Start the test Chrome with --mute-audio.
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
const stats = () => evaluate('({ x: window.paperAdd.x, y: window.paperAdd.y, mode: window.paperAdd.mode })');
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

async function open() {
  await send('Page.navigate', { url: page });
  await sleep(150);
  await evaluate('new Promise((ok) => (function w() { if (window.paperAdd?.frames > 2) return ok(); setTimeout(w, 30); })())');
  await sleep(500);
}

let falls = 0;
// Holds the present input for `seconds`. Directions: 0 away from the camera, +90 left.
async function segment(label, seconds, wanted) {
  const points = [{ ...(await stats()), t: 0 }];
  const begun = Date.now();
  while (Date.now() - begun < seconds * 1000) {
    await sleep(100);
    points.push({ ...(await stats()), t: (Date.now() - begun) / 1000 });
  }
  const fell = points.some((p, i) => i > 0 && p.mode === 1 && points[i - 1].mode === 0);
  falls += fell;
  const travel = (from, to) => {
    const a = points.find((p) => p.t >= from) ?? points[0];
    const b = points.find((p) => p.t >= to) ?? points[points.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return { speed: Math.hypot(dx, dy) / Math.max(b.t - a.t, 0.01), direction: (Math.atan2(dy, dx) * 180) / Math.PI };
  };
  const last = travel(seconds - 1, seconds);
  let text = `  ${label.padEnd(22)} speed in the last second ${last.speed.toFixed(2)} m/s`;
  if (wanted !== undefined) {
    let reached = null;
    for (let t = 0.6; t <= seconds; t += 0.2) {
      const error = Math.abs(((travel(t - 0.5, t).direction - wanted + 900) % 360) - 180);
      if (error < 20) reached ??= t;
      else reached = null;
    }
    text += `, asked ${wanted}°, there after ${reached === null ? 'never' : `${reached.toFixed(1)} s`}`;
  }
  console.log(`${text}${fell ? ', FELL' : ''}`);
}

async function sequences(title, move, jog) {
  console.log(title);
  await open();
  await move('up');
  // Short parts, so that the whole line stays inside the arena.
  await segment('walk', 1.5, 0);
  await jog(true);
  await segment('walk to jog', 2, 0);
  await shot(`${title}-jog`);
  await jog(false);
  await segment('jog to walk', 2.5, 0);
  await move(null);
  await segment('stop', 3);

  await open();
  await jog(true);
  await move('up');
  await segment('jog from a stand', 3, 0);
  await move(null);
  await jog(false);
  await segment('stop from a jog', 3.5);

  for (const [side, angle] of [['left', 90], ['right', -90], ['down', 180]]) {
    await open();
    await jog(true);
    await move('up');
    await segment('jog', 2, 0);
    await move(side);
    await segment(`jog, turn ${side}`, 3.5, angle);
    await move(null);
    await jog(false);
  }

  await open();
  await move('up');
  await sleep(1000);
  const zig = ['left', 'up', 'right', 'up'];
  const before = falls;
  for (let i = 0; i < 12; i += 1) {
    await jog(i % 3 !== 2);
    await move(zig[i % 4]);
    const points = [await stats()];
    for (let k = 0; k < 8; k += 1) {
      await sleep(100);
      points.push(await stats());
    }
    falls += points.some((p, n) => n > 0 && p.mode === 1 && points[n - 1].mode === 0);
  }
  await move(null);
  await jog(false);
  console.log(`  zigzag, 12 changes with the control on and off: ${falls - before} falls`);
  await shot(`${title}-zigzag`);
}

const CODES = { up: 'KeyW', left: 'KeyA', right: 'KeyD', down: 'KeyS' };
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
let held = null;
await sequences('keyboard', async (direction) => {
  // The new key goes down before the old one goes up, so that the command never drops to a stop between them.
  if (direction === held) return;
  if (direction) await key('keyDown', CODES[direction]);
  if (held) await key('keyUp', CODES[held]);
  held = direction;
}, (on) => key(on ? 'keyDown' : 'keyUp', 'ShiftLeft'));

const AXES = { up: [0, -1], left: [-1, 0], right: [1, 0], down: [0, 1] };
await sequences('controller', (d) => evaluate(`window.__pad.axes[0] = ${d ? AXES[d][0] : 0}; window.__pad.axes[1] = ${d ? AXES[d][1] : 0};`),
  (on) => evaluate(`window.__pad.buttons[7] = ${on ? 1 : 0};`));
console.log(`falls in all segments: ${falls}`);
console.log(`hint: ${await evaluate("document.getElementById('hint').textContent")}`);
console.log(`notice: ${await evaluate("document.getElementById('notice').textContent")}`);
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close').catch(() => {});
socket.close();
