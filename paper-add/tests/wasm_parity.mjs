// Steps the same environments as wasm_parity.py in the WebAssembly build and compares the states.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const [wasmPath, folder, countText, stepsText] = process.argv.slice(2);
const count = Number(countText);
const steps = Number(stepsText);
const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmPath)), {}).exports;
wasm.__wasm_call_ctors?.();

const alloc = (Type, source) => {
  const length = typeof source === 'number' ? source : source.length;
  const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
  if (!pointer) throw new Error('out of memory');
  const make = () => new Type(wasm.memory.buffer, pointer, length);
  make().set(typeof source === 'number' ? new Type(length) : source);
  return { args: [pointer, length], view: make };
};
const load = (name, Type = Float32Array) => {
  const bytes = readFileSync(join(folder, name));
  return new Type(bytes.buffer, bytes.byteOffset, bytes.length / 4);
};

const sizes = alloc(Uint32Array, 8);
wasm.add_sizes(...sizes.args);
const [STATE, OBS, DISC, NU] = sizes.view();

const table = alloc(Float32Array, load('table'));
const clips = alloc(Float32Array, load('clips'));
const state = alloc(Float32Array, load('start'));
const rng = alloc(Uint32Array, load('rng', Uint32Array));
const actions = load('actions');
const action = alloc(Float32Array, count * NU);
const obs = alloc(Float32Array, count * OBS);
const disc = alloc(Float32Array, count * DISC);
const demo = alloc(Float32Array, count * DISC);
const done = alloc(Uint32Array, count);
const task = alloc(Float32Array, count);

const begun = performance.now();
for (let t = 0; t < steps; t += 1) {
  action.view().set(actions.subarray(t * count * NU, (t + 1) * count * NU));
  wasm.add_step(...table.args, ...clips.args, ...state.args, ...rng.args, ...action.args, 0, 0, ...obs.args, ...disc.args, ...demo.args, ...done.args, ...task.args);
}
const perStep = (performance.now() - begun) / (steps * count);

const compare = (mine, name) => {
  const native = load(name);
  let worst = 0;
  for (let i = 0; i < native.length; i += 1) worst = Math.max(worst, Math.abs(mine[i] - native[i]));
  return worst;
};
const stateDiff = compare(state.view(), 'native');
const obsDiff = compare(obs.view(), 'obs');
console.log(`wasm vs native after ${steps} control steps of ${count} bodies: state ${stateDiff} obs ${obsDiff}; ${perStep.toFixed(3)} ms per control step`);
if (!(stateDiff < 1e-3 && obsDiff < 1e-3)) process.exit(1);
