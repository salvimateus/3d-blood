// The network in Blood (WebAssembly) against PyTorch, on the same observations.
// Usage: node tests/policy_parity.mjs (needs build/add.wasm and tools/export_policy.py)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const load = (name) => {
  const bytes = readFileSync(join(root, 'build', name));
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
};
const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(root, 'build/add.wasm'))), {}).exports;
wasm.__wasm_call_ctors?.();
const alloc = (source) => {
  const length = typeof source === 'number' ? source : source.length;
  const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
  if (!pointer) throw new Error('out of memory');
  const view = () => new Float32Array(wasm.memory.buffer, pointer, length);
  if (typeof source !== 'number') view().set(source);
  return { args: [pointer, length], view };
};

const meta = JSON.parse(readFileSync(join(root, 'build/game/meta.json'), 'utf8'));
const observations = load('game/test_obs.bin');
const ACTIONS = 28;
const policies = [['policy.bin', 'test_actions.bin'], ...(meta.runner ? [['policy_run.bin', 'test_actions_run.bin']] : []),
  ...(meta.skills ?? []).map((name) => [`policy_${name}.bin`, `test_actions_${name}.bin`])];
for (const [name, actions] of policies) {
  const weights = alloc(load(`game/${name}`));
  const expected = load(`game/${actions}`);
  const count = expected.length / ACTIONS;
  const size = observations.length / count;
  const obs = alloc(size);
  const action = alloc(ACTIONS);
  let worst = 0;
  const begun = performance.now();
  for (let i = 0; i < count; i += 1) {
    obs.view().set(observations.subarray(i * size, (i + 1) * size));
    wasm.add_policy(...weights.args, ...obs.args, ...action.args);
    const out = action.view();
    for (let k = 0; k < ACTIONS; k += 1) worst = Math.max(worst, Math.abs(out[k] - expected[i * ACTIONS + k]));
  }
  console.log(`${name}: ${count} inputs, largest difference to PyTorch ${worst.toExponential(2)}, ${((performance.now() - begun) / count).toFixed(2)} ms each`);
  if (!(worst < 1e-4)) process.exit(1);
}
