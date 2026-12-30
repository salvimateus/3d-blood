// Plays the game in WebAssembly with scripted input and reports what the character does.
// Usage: node tests/game_scenarios.mjs [trials]   (needs build/add.wasm and build/game)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const TRIALS = Number(process.argv[2] ?? 10);
const bytes = (name) => readFileSync(join(root, 'build', name));
const floats = (name) => {
  const b = bytes(name);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const meta = JSON.parse(bytes('game/meta.json').toString());
const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes('add.wasm')), {}).exports;
wasm.__wasm_call_ctors?.();
const alloc = (source, Type = Float32Array) => {
  const length = typeof source === 'number' ? source : source.length;
  const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
  if (!pointer) throw new Error('out of memory');
  const view = () => new Type(wasm.memory.buffer, pointer, length);
  view().set(typeof source === 'number' ? new Type(length) : source);
  return { args: [pointer, length], view };
};

const frames = alloc(floats('game/frames.bin'));
const clips = alloc(floats('game/clips.bin'));
const table = alloc(frames.view().length / 34 * 77);
wasm.add_motion_build(...frames.args, ...clips.args, ...table.args);
const weights = alloc(floats('game/policy.bin'));
const roles = alloc(Uint32Array.from(meta.roles), Uint32Array);
const input = alloc(15);
const events = alloc(6);
const status = alloc(8);
const used = alloc(16);
const camera = alloc(Float32Array.of(0, 0, 1, 1.78, 0, 0, 0, 0));
const uniforms = alloc(36 + 24 * 16);

const runner = meta.runner ? alloc(floats('game/policy_run.bin')) : null;
const newGame = (seed) => {
  const handle = wasm.add_game_new(...table.args, ...clips.args, ...weights.args, ...roles.args, seed);
  if (runner) wasm.add_game_runner(handle, ...runner.args);
  return handle;
};
const NAMES = ['x', 'y', 'run', 'jump', 'crouch', 'punch', 'limp', 'throw'];
let steps = 0;
let stepMs = 0;

// Runs `seconds` with the held input; `press` fields are on in the first step only.
function play(handle, seconds, held = {}, press = {}) {
  const log = { falls: 0, rises: 0, hits: 0, throws: 0, feet: 0, clips: new Set(), minHeight: 10, maxHeight: 0, restarts: 0, modes: [] };
  for (let i = 0; i < Math.round(seconds * 30); i += 1) {
    const now = { ...held, ...(i === 0 ? press : {}) };
    input.view().set([...NAMES.map((n) => Number(now[n] ?? 0)), 0, 0, 0, 0, 0, 0, Number(now.kick ?? 0)]);
    const begun = performance.now();
    wasm.add_game_step(handle, ...input.args, ...events.args, ...status.args, ...used.args);
    stepMs += performance.now() - begun;
    steps += 1;
    wasm.add_game_view(handle, 1, 1 / 30, ...camera.args, ...uniforms.args);
    const [step, hit, , fall, thrown, rise] = events.view();
    const [mode, clip, height, x, y, speed] = status.view();
    log.commands?.push(Float32Array.from(used.view()));
    if (![height, x, y, speed].every(Number.isFinite) || !uniforms.view().every(Number.isFinite)) throw new Error('not a number');
    log.feet += step > 0;
    log.hits += hit > 0;
    log.falls += fall > 0;
    log.throws += thrown > 0;
    log.rises += rise > 0;
    log.clips.add(meta.clips[clip]);
    log.minHeight = Math.min(log.minHeight, height);
    log.maxHeight = Math.max(log.maxHeight, height);
    log.modes.push(mode);
    log.last = { mode, clip: meta.clips[clip], height, x, y, speed };
  }
  return log;
}

const tally = {};
const count = (name, ok, detail) => {
  tally[name] ??= { ok: 0, of: 0, detail: [] };
  tally[name].ok += ok ? 1 : 0;
  tally[name].of += 1;
  if (detail !== undefined) tally[name].detail.push(detail);
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

for (let trial = 0; trial < TRIALS; trial += 1) {
  const g = newGame(1000 + trial * 77);
  const stand = play(g, 6);
  count('stand 6 s without a fall', stand.falls === 0);

  wasm.add_game_restart(g, 1000 + trial * 77, 0);
  play(g, 1);
  const a = play(g, 0.05).last;
  const walk = play(g, 8, { y: 1 });
  count('walk 8 s without a fall', walk.falls === 0, +(distance(a, walk.last) / 8).toFixed(2));
  const turnFrom = play(g, 2, { y: 1 }).last;
  const turned = play(g, 4, { x: 1 });
  const straight = play(g, 2, { x: 1 });
  count('turn and keep balance', turned.falls + straight.falls === 0);
  play(g, 3, {});
  const stopped = play(g, 2);
  count('stop and stand', stopped.falls === 0, +stopped.last.speed.toFixed(2));
  void turnFrom;

  wasm.add_game_restart(g, 1000 + trial * 77, 0);
  const start = play(g, 0.5).last;
  const run = play(g, 8, { y: 1, run: 1 });
  count('run 8 s without a fall', run.falls === 0, +(distance(start, run.last) / 8).toFixed(2));
  const back = play(g, 4, {});
  count('brake from a run', back.falls === 0);

  for (const [button, label] of [['jump', 'jump'], ['crouch', 'crouch'], ['punch', 'punch'], ['kick', 'kick']]) {
    wasm.add_game_restart(g, 1000 + trial * 77, 0);
    play(g, 1);
    const act = play(g, 6, {}, { [button]: 1 });
    count(`${label} and land`, act.falls === 0 && act.clips.size > 1, +act.maxHeight.toFixed(2));
  }

  wasm.add_game_restart(g, 1000 + trial * 77, 0);
  play(g, 1);
  const limp = play(g, 9, {}, { limp: 1 });
  const after = play(g, 3);
  count('limp (B) falls', limp.minHeight < 0.45, +limp.minHeight.toFixed(2));
  count('gets up after limp', after.last.mode === 0 && after.last.height > 0.7 && after.falls === 0);

  wasm.add_game_restart(g, 1000 + trial * 77, 0);
  play(g, 1);
  let falls = 0;
  let hits = 0;
  for (let k = 0; k < 5; k += 1) {
    const ball = play(g, 2.5, {}, { throw: 1 });
    falls += ball.falls;
    hits += ball.hits;
  }
  count('5 balls while standing, no fall', falls === 0, hits);
  wasm.add_game_restart(g, 1000 + trial * 77, 0);
  falls = 0;
  for (let k = 0; k < 5; k += 1) falls += play(g, 2.5, { y: 1 }, { throw: 1 }).falls;
  count('5 balls while walking, no fall', falls === 0);
}

for (const [name, t] of Object.entries(tally)) {
  const mean = t.detail.length ? ` (mean ${(t.detail.reduce((s, v) => s + v, 0) / t.detail.length).toFixed(2)})` : '';
  console.log(`${name.padEnd(36)} ${t.ok}/${t.of}${mean}`);
}

// Stress: random buttons for five minutes of game time.
const stress = newGame(7);
let random = 12345;
const next = () => ((random = (random * 48271) % 2147483647) / 2147483647);
let falls = 0;
let rises = 0;
for (let i = 0; i < 600; i += 1) {
  const held = { x: next() * 2 - 1, y: next() * 2 - 1, run: next() < 0.3 ? 1 : 0 };
  const press = { jump: next() < 0.1, crouch: next() < 0.07, punch: next() < 0.07, kick: next() < 0.07, limp: next() < 0.05, throw: next() < 0.4 };
  const log = play(stress, 0.5, held, press);
  falls += log.falls;
  rises += log.rises;
}
console.log(`stress 300 s: finite values, ${falls} falls, ${rises} get-ups`);
console.log(`control step in WebAssembly: ${(stepMs / steps).toFixed(2)} ms mean over ${steps} steps`);
