// The skills on the page with real keys, from a stand and from a walk: the clip that plays and whether he falls.
// Usage: node tools/skills.mjs <page.html> <screenshot folder> [cdp port]. Start the test Chrome with --mute-audio.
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
  if (m.method === 'Runtime.exceptionThrown') messages.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Log.entryAdded') messages.push(m.params.entry.text);
  waiting.get(m.id)?.(m);
  waiting.delete(m.id);
};
const send = (method, params = {}) => new Promise((ok) => {
  const n = ++id;
  waiting.set(n, (m) => ok(m.result));
  socket.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const stats = () => evaluate('({ clip: window.paperCreature.clip, limp: window.paperCreature.limp, z: window.paperCreature.z })');
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

for (const [name, code, hold] of [['punch', 'KeyJ', 0], ['kick', 'KeyK', 0], ['crouch', 'KeyX', 3]]) {
  for (const walking of [false, true]) {
    await send('Page.navigate', { url: page });
    await sleep(200);
    await evaluate('new Promise((ok) => (function w() { if (window.paperCreature?.steps > 5) return ok(); setTimeout(w, 50); })())');
    await sleep(600);
    if (walking) {
      await key('keyDown', 'KeyD');
      await sleep(1200);
      await key('keyUp', 'KeyD');
    }
    await key('keyDown', code);
    if (!hold) {
      await sleep(80);
      await key('keyUp', code);
    }
    const clips = new Set();
    let fell = false;
    let low = 9;
    for (let i = 0; i < 40; i += 1) {
      await sleep(100);
      const s = await stats();
      clips.add(s.clip);
      fell ||= Boolean(s.limp);
      low = Math.min(low, s.z);
      if (i === (hold ? 15 : name === 'kick' ? 4 : 3)) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(`${folder}/${name}-${walking ? 'walk' : 'stand'}.png`, Buffer.from(data, 'base64'));
      }
      if (hold && i === hold * 10) await key('keyUp', code);
    }
    console.log(`${name.padEnd(7)} from a ${walking ? 'walk ' : 'stand'}: clips ${[...clips].join(',')}, lowest pelvis ${low.toFixed(2)}${fell ? ', FELL' : ', no fall'}`);
  }
}
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close');
socket.close();
