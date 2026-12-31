// Drives the robot with its policy by real keys: stand, walk, turn, run, stop, over the course. Reports falls.
// Usage: node tools/drive.mjs <page.html> <screenshot folder> [cdp port]. Start the test Chrome with --mute-audio.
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
const stats = () => evaluate('({ x: window.paperCreature.x, z: window.paperCreature.z, limp: window.paperCreature.limp, facing: window.paperCreature.facing })');
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${folder}/${name}.png`, Buffer.from(data, 'base64'));
};
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: page });
await sleep(200);
await evaluate('new Promise((ok) => (function w() { if (window.paperCreature?.steps > 5) return ok(); setTimeout(w, 50); })())');
await sleep(500);

let falls = 0;
async function hold(label, codes, seconds, picture) {
  for (const code of codes) await key('keyDown', code);
  const first = await stats();
  let last = first;
  let fell = 0;
  for (let i = 0; i < seconds * 10; i += 1) {
    await sleep(100);
    const s = await stats();
    if (s.limp && !last.limp) fell += 1;
    last = s;
  }
  if (picture) await shot(picture);
  for (const code of codes) await key('keyUp', code);
  falls += fell;
  console.log(`${label.padEnd(16)} x ${first.x.toFixed(1)} -> ${last.x.toFixed(1)} (${(Math.abs(last.x - first.x) / seconds).toFixed(2)} m/s), ` +
    `pelvis ${last.z.toFixed(2)}, facing ${last.facing}${fell ? `, FELL ${fell}` : ''}`);
}
await hold('stand', [], 3, 'policy-stand');
await hold('walk right', ['KeyD'], 3, 'policy-walk');
await hold('stop', [], 2);
await hold('walk left', ['KeyA'], 4);
await hold('stop', [], 2);
await hold('run right', ['ShiftLeft', 'KeyD'], 2, 'policy-run');
await hold('stop', [], 2);
await hold('walk up course', ['KeyD'], 6, 'policy-slope');
await hold('walk on', ['KeyD'], 6, 'policy-steps');
await hold('stop', [], 2);
console.log(`falls: ${falls}`);
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close');
socket.close();
