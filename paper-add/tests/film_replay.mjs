// A recorded session must replay to the same bits, and a timeline written by hand must give the same motion
// each time, in the page code (web/film.js, WebAssembly) and in the native runner (tools/film.py).
// Usage: node tests/film_replay.mjs [timeline.json native.json]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bytes = (name) => readFileSync(join(root, 'build', name));
const floats = (name) => {
  const b = bytes(name);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const source = readFileSync(join(root, 'web/film.js'), 'utf8');
const { rowsOf, createRecorder } = new Function(`${source}; return { rowsOf, createRecorder };`)();

const meta = JSON.parse(bytes('game/meta.json').toString());
const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes('add.wasm')), {}).exports;
wasm.__wasm_call_ctors?.();
const alloc = (from, Type = Float32Array) => {
  const length = typeof from === 'number' ? from : from.length;
  const pointer = wasm.blood_alloc(Math.max(length, 1) * 4, 16) >>> 0;
  const view = () => new Type(wasm.memory.buffer, pointer, length);
  view().set(typeof from === 'number' ? new Type(length) : from);
  return { args: [pointer, length], view };
};
const frames = alloc(floats('game/frames.bin'));
const clips = alloc(floats('game/clips.bin'));
const table = alloc(frames.view().length / 34 * 77);
wasm.add_motion_build(...frames.args, ...clips.args, ...table.args);
const weights = alloc(floats('game/policy.bin'));
const roles = alloc(Uint32Array.from(meta.roles), Uint32Array);
const handle = wasm.add_game_new(...table.args, ...clips.args, ...weights.args, ...roles.args, 1);
if (meta.runner) wasm.add_game_runner(handle, ...alloc(floats('game/policy_run.bin')).args);
for (const name of meta.skills ?? []) {
  wasm.add_game_skill(handle, ['jump', 'crouch', 'punch', 'kick', 'getup'].indexOf(name), ...alloc(floats(`game/policy_${name}.bin`)).args);
}
const input = alloc(15);
const events = alloc(6);
const status = alloc(8);
const used = alloc(16);
const track = alloc(8 * 139);
const snapshot = () => {
  wasm.add_game_track(handle, ...track.args);
  return Float32Array.from(track.view());
};
const play = (timeline, variation = 0, seed = timeline.seed ?? 1) => {
  wasm.add_game_restart(handle, seed, variation);
  const rows = alloc(rowsOf(timeline.events));
  wasm.add_game_timeline(handle, ...rows.args);
  const out = [];
  const seconds = timeline.duration ?? 20;
  for (let i = 0; i < Math.round(seconds * 30); i += 1) {
    wasm.add_game_play(handle, ...events.args, ...status.args, ...used.args);
    out.push(snapshot());
  }
  return out;
};
const largest = (a, b) => {
  let worst = 0;
  for (let i = 0; i < a.length; i += 1) for (let k = 0; k < a[i].length; k += 1) worst = Math.max(worst, Math.abs(a[i][k] - b[i][k]));
  return worst;
};
let failed = false;
const check = (name, ok, detail) => {
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail}`);
};

// A live session with a stick that changes, the actions and an aimed ball.
wasm.add_game_restart(handle, 33, 0);
const recorder = createRecorder(33);
const live = [];
for (let i = 0; i < 600; i += 1) {
  const stick = i < 30 ? [0, 0] : i < 200 ? [0, 1] : i < 330 ? [Math.sin(i / 25), Math.cos(i / 25)] : [0, 0];
  const run = i > 120 && i < 200 ? 1 : 0;
  const ray = i === 450 ? [2, 1.5, 1.2, -2, -1.5, -0.2] : [0, 0, 0, 0, 0, 0];
  input.view().set([...stick, run, i === 240 ? 1 : 0, i === 280 ? 1 : 0, 0, i === 340 ? 1 : 0, i === 450 ? 2 : i === 80 ? 1 : 0, ...ray]);
  wasm.add_game_step(handle, ...input.args, ...events.args, ...status.args, ...used.args);
  recorder.add(used.view());
  live.push(snapshot());
}
const take = JSON.parse(JSON.stringify(recorder.timeline()));
const replay = play(take);
check('a replay repeats the recorded session', largest(live, replay) === 0, `(largest difference ${largest(live, replay)}, ${take.events.length} events)`);

const written = JSON.parse(readFileSync(join(root, 'timelines/demo.json'), 'utf8'));
written.duration = 30;
check('a written timeline gives the same motion twice', largest(play(written), play(written)) === 0, '');
const other = largest(play(written, 0.3, 1), play(written, 0.3, 5));
check('another seed with variation gives another take', other > 0.01, `(largest difference ${other.toFixed(2)})`);

// The native runner against the page code.
if (process.argv[2]) {
  const timeline = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const native = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  timeline.duration = native.frames / native.fps;
  const page = play(timeline, native.variation, native.seed);
  const stride = 240 / native.fps;
  const picked = [];
  page.forEach((step, n) => {
    for (let i = 0; i < 8; i += 1) if ((n * 8 + i + 1) % stride === 0) picked.push(step.subarray(i * 139, i * 139 + 105));
  });
  let worst = 0;
  native.positions.forEach((frame, n) => frame.forEach((p, b) => p.forEach((v, k) => {
    worst = Math.max(worst, Math.abs(picked[n][b * 7 + k] - v));
  })));
  check('the native runner gives the motion of the page', worst < 2e-5, `(largest joint difference ${worst.toExponential(1)} m over ${native.frames} frames)`);
}
process.exit(failed ? 1 : 0);
