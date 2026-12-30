// The punch or the kick on the page, with real CDP keys and then a stub controller behind an idle virtual device: from a stand,
// twice in a row, from a walk and after a run. A press counts when the game plays the clip of the skill.
// Usage: node tests/punch.mjs <page.html> <screenshot folder> [cdp port] [punch|kick].
// Start the test Chrome with --mute-audio.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const page = `file://${resolve(process.argv[2])}`;
const folder = resolve(process.argv[3]);
const port = Number(process.argv[4] ?? 9459);
const skill = process.argv[5] ?? 'punch';
const { clip, code, button } = { punch: { clip: 5, code: 'KeyJ', button: 2 }, kick: { clip: 6, code: 'KeyK', button: 3 } }[skill];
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
const stats = () => evaluate('({ clip: window.paperAdd.clip, mode: window.paperAdd.mode, speed: window.paperAdd.speed })');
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

let failed = 0;
async function punch(label, input, picture) {
  await input(true);
  await sleep(100);
  await input(false);
  await sleep(skill === 'kick' ? 900 : 350);
  if (picture) await shot(picture);
  const during = await stats();
  await sleep(skill === 'kick' ? 2600 : 1600);
  const after = await stats();
  const ok = during.clip === clip && after.clip !== clip && after.mode === 0;
  failed += !ok;
  console.log(`  ${label.padEnd(24)} ${ok ? 'ok' : 'NOT'} (clip during ${during.clip}, after ${after.clip}, mode ${after.mode})`);
}

const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
const keyboard = {
  punch: (on) => key(on ? 'keyDown' : 'keyUp', code),
  walk: (on) => key(on ? 'keyDown' : 'keyUp', 'KeyW'),
  run: (on) => key(on ? 'keyDown' : 'keyUp', 'ShiftLeft'),
};
const controller = {
  punch: (on) => evaluate(`window.__pad.buttons[${button}] = ${on ? 1 : 0};`),
  walk: (on) => evaluate(`window.__pad.axes[1] = ${on ? -1 : 0};`),
  run: (on) => evaluate(`window.__pad.buttons[7] = ${on ? 1 : 0};`),
};
for (const [title, input] of [['keyboard', keyboard], ['controller', controller]]) {
  console.log(title);
  await send('Page.navigate', { url: page });
  await sleep(150);
  await evaluate('new Promise((ok) => (function w() { if (window.paperAdd?.frames > 2) return ok(); setTimeout(w, 30); })())');
  await sleep(1000);
  await punch('from a stand', input.punch, `${title}-${skill}`);
  await punch('again at once', input.punch);
  await input.walk(true);
  await sleep(1500);
  await punch('with the walk held', input.punch);
  await input.walk(false);
  await sleep(1000);
  await input.run(true);
  await input.walk(true);
  await sleep(1500);
  await input.run(false);
  await input.walk(false);
  await sleep(2000);
  await punch('after a run', input.punch);
}
console.log(`failed: ${failed}`);
console.log(`hint: ${await evaluate("document.getElementById('hint').textContent")}`);
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close').catch(() => {});
socket.close();
