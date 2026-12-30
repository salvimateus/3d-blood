// Falls and get-ups on the page: B with a real key while standing, walking and running, then the wait until the
// character stands again. Usage: node tests/getup.mjs <page.html> <screenshot folder> [cdp port]. Start the test
// Chrome with --mute-audio.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const page = `file://${resolve(process.argv[2])}`;
const folder = resolve(process.argv[3]);
const port = Number(process.argv[4] ?? 9459);
mkdirSync(folder, { recursive: true });
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok) => { socket.onopen = ok; });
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
  if (m.method === 'Runtime.exceptionThrown') messages.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Log.entryAdded') messages.push(m.params.entry.text);
};
const send = (method, params = {}) => new Promise((ok) => {
  const n = ++id;
  waiting.set(n, (m) => ok(m.result));
  socket.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const stats = () => evaluate('({ mode: window.paperAdd.mode, z: window.paperAdd.height, clip: window.paperAdd.clip })');
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

for (const [label, held] of [['from a stand', []], ['from a walk', ['KeyW']], ['from a run', ['ShiftLeft', 'KeyW']]]) {
  await send('Page.navigate', { url: page });
  await sleep(150);
  await evaluate('new Promise((ok) => (function w() { if (window.paperAdd?.frames > 2) return ok(); setTimeout(w, 30); })())');
  await sleep(500);
  for (const code of held) await key('keyDown', code);
  await sleep(1500);
  await key('keyDown', 'KeyB');
  await key('keyUp', 'KeyB');
  for (const code of held) await key('keyUp', code);
  const begun = Date.now();
  let started = null;
  let stood = null;
  let limps = 0;
  let before = 0;
  let pictured = false;
  while (Date.now() - begun < 15000) {
    await sleep(100);
    const s = await stats();
    const t = (Date.now() - begun) / 1000;
    if (s.mode === 1 && before === 0) limps += 1;
    before = s.mode;
    if (started === null && limps && s.mode === 0) started = t;
    if (started !== null && !pictured && t > started + 1.5) {
      pictured = true;
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(`${folder}/${label.replaceAll(' ', '-')}.png`, Buffer.from(data, 'base64'));
    }
    if (started !== null && s.mode === 0 && s.z > 0.8 && t > started + 1.0) {
      stood = t;
      break;
    }
  }
  console.log(`fall ${label.padEnd(13)} get-up began ${started?.toFixed(1) ?? 'never'} s after B, standing ${stood?.toFixed(1) ?? 'never'} s, limp states ${limps}`);
}
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close');
socket.close();
