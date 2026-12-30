// The crouch on the page, with real CDP keys and then a stub controller behind an idle virtual device: stand,
// crouch and hold 5 s, stand up, crouch from a walk, run and stop.
// Usage: node tests/crouch.mjs <page.html> <screenshot folder> [cdp port]. Start the test Chrome with --mute-audio.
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
const stats = () => evaluate('({ x: window.paperAdd.x, y: window.paperAdd.y, z: window.paperAdd.height, mode: window.paperAdd.mode })');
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

let falls = 0;
async function segment(label, seconds, picture) {
  const points = [{ ...(await stats()), t: 0 }];
  const begun = Date.now();
  let taken = false;
  while (Date.now() - begun < seconds * 1000) {
    await sleep(100);
    points.push({ ...(await stats()), t: (Date.now() - begun) / 1000 });
    if (picture && !taken && Date.now() - begun > seconds * 600) {
      taken = true;
      await shot(picture);
    }
  }
  const fell = points.some((p, i) => i > 0 && p.mode === 1 && points[i - 1].mode === 0);
  falls += fell;
  const a = points.find((p) => p.t >= seconds - 1) ?? points[0];
  const b = points[points.length - 1];
  const speed = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(b.t - a.t, 0.01);
  console.log(`  ${label.padEnd(22)} pelvis ${Math.min(...points.map((p) => p.z)).toFixed(2)} to ${Math.max(...points.map((p) => p.z)).toFixed(2)} m, ` +
    `at the end ${b.z.toFixed(2)} m, speed ${speed.toFixed(2)} m/s${fell ? ', FELL' : ''}`);
}

const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
const keyboard = {
  walk: (on) => key(on ? 'keyDown' : 'keyUp', 'KeyW'),
  run: (on) => key(on ? 'keyDown' : 'keyUp', 'ShiftLeft'),
  crouch: (on) => key(on ? 'keyDown' : 'keyUp', 'KeyX'),
  jump: (on) => key(on ? 'keyDown' : 'keyUp', 'Space'),
};
const controller = {
  walk: (on) => evaluate(`window.__pad.axes[1] = ${on ? -1 : 0};`),
  run: (on) => evaluate(`window.__pad.buttons[7] = ${on ? 1 : 0};`),
  crouch: (on) => evaluate(`window.__pad.buttons[6] = ${on ? 1 : 0};`),
  // The press must last more than one frame for the page to see it.
  jump: async (on) => {
    await evaluate(`window.__pad.buttons[0] = ${on ? 1 : 0};`);
    await sleep(100);
  },
};

for (const [title, input] of [['keyboard', keyboard], ['controller', controller]]) {
  console.log(title);
  await send('Page.navigate', { url: page });
  await sleep(150);
  await evaluate('new Promise((ok) => (function w() { if (window.paperAdd?.frames > 2) return ok(); setTimeout(w, 30); })())');
  await segment('stand', 2, `${title}-stand`);
  await input.jump(true);
  await input.jump(false);
  await segment('jump', 3.5, `${title}-jump`);
  await input.crouch(true);
  await segment('crouch and hold 5 s', 5.5, `${title}-crouch`);
  await input.crouch(false);
  await segment('stand up', 3);
  await input.walk(true);
  await segment('walk', 2);
  await input.crouch(true);
  await segment('walk, crouch', 3, `${title}-walk-crouch`);
  await input.crouch(false);
  await segment('walk again', 3);
  await input.run(true);
  await segment('run', 2);
  await input.run(false);
  await input.walk(false);
  await segment('stop from a run', 3);
}
console.log(`falls in all segments: ${falls}`);
console.log(`hint: ${await evaluate("document.getElementById('hint').textContent")}`);
console.log(`notice: ${await evaluate("document.getElementById('notice').hidden ? 'hidden' : document.getElementById('notice').textContent")}`);
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close').catch(() => {});
socket.close();
