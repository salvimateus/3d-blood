// Drives the page with real CDP input and takes screenshots.
// Usage: node tools/check.mjs <page.html> <screenshot folder> [cdp port]. Start the test Chrome with --mute-audio.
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
const state = async (label) => console.log(label, JSON.stringify(await evaluate('(({x, z, limp, clip, facing}) => ({x: +x.toFixed(2), z: +z.toFixed(2), limp, clip, facing}))(window.paperCreature)')));
const shot = async (name, clip) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 3 } } : {}) });
  writeFileSync(`${folder}/${name}.png`, Buffer.from(data, 'base64'));
};
const click = async (name) => {
  const at = await evaluate(`(() => { const b = document.querySelector('[data-press="${name}"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
};
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code });

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: page });
await sleep(1200);
await shot('stand');
await shot('close', { x: 440, y: 260, width: 400, height: 330 });
await state('stand');
await click('walk');
await sleep(1300);
await shot('walk', { x: 440, y: 240, width: 400, height: 350 });
await state('walk');
await click('run');
await sleep(1200);
await shot('run');
await state('run');
await click('stop');
await click('turn');
await sleep(120);
await state('turning');
await sleep(600);
for (const name of ['jump', 'punch', 'kick']) {
  await click(name);
  await sleep(name === 'punch' ? 450 : name === 'jump' ? 1000 : 560);
  await shot(name, { x: 440, y: 180, width: 400, height: 400 });
  await state(name);
  await sleep(1800);
}
await key('keyDown', 'KeyX');
await sleep(1500);
await shot('crouch', { x: 440, y: 260, width: 400, height: 330 });
await state('crouch');
await key('keyUp', 'KeyX');
await sleep(1500);
await click('motors');
await sleep(1500);
await state('motors off');
await shot('limp');
await click('ball');
await click('ball');
await sleep(500);
await shot('balls');
// Drag the robot up and let it fall.
const at = await evaluate('(() => { const c = document.getElementById("scene").getBoundingClientRect(); return [c.width, c.height]; })()');
// The place of the root on the screen: the camera keeps the robot near the middle.
const root = await evaluate('(() => { const s = window.paperCreature; const c = document.getElementById("scene"); const scale = Math.min(c.clientHeight / 3.9, c.clientWidth / 4); return [c.clientWidth / 2 + (s.x - s.cameraX) * scale, c.clientHeight * 0.76 - s.z * scale]; })()');
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: root[0], y: root[1], button: 'left', clickCount: 1 });
for (let i = 1; i <= 12; i += 1) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: root[0] + i * 12, y: root[1] - i * 22, button: 'left' });
  await sleep(50);
}
await sleep(400);
await shot('drag');
await state('dragged');
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: root[0] + 144, y: root[1] - 264, button: 'left', clickCount: 1 });
await sleep(1500);
await state('released');
await click('stop');
await sleep(800);
await state('motors on again');
// A stub controller behind an idle virtual device.
await evaluate(`(() => { window.__pad = { axes: [0, 0], buttons: Array(17).fill(0) };
  const idle = { connected: true, index: 0, mapping: '', axes: [0, 0], buttons: [] };
  navigator.getGamepads = () => [idle, { connected: true, index: 1, mapping: 'standard', axes: window.__pad.axes, buttons: window.__pad.buttons.map((v) => ({ pressed: v > 0.5, value: v })) }]; })()`);
await sleep(200);
await evaluate('window.__pad.axes[0] = 1');
await sleep(1200);
await state('controller right');
await evaluate('window.__pad.axes[0] = -1');
await sleep(1200);
await state('controller left');
await evaluate('window.__pad.axes[0] = 0');
await sleep(500);
await state('controller idle');
console.log('fps', await evaluate('new Promise((ok) => { const s = window.paperCreature.frames; setTimeout(() => ok((window.paperCreature.frames - s) / 2), 2000); })'));
console.log('ms per step', await evaluate('(window.paperCreature.stepMs / window.paperCreature.steps).toFixed(3)'));
console.log(`console: ${JSON.stringify(messages)}`);
await send('Page.close').catch(() => {});
socket.close();
