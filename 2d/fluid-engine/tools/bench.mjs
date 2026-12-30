// Physics time of one game in Node: node bench.mjs <game> [steps] [press bits at the first step].
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const [name, steps = '900', press = '0'] = process.argv.slice(2);
const loadFx = new Function(`${readFileSync(join(engine, 'web/bridge.js'), 'utf8')}; return loadFx;`)();
const sim = loadFx(readFileSync(join(engine, 'build', name, 'fx.wasm')))(0);
const input = new Float32Array(32);
input[1] = 8;
input[2] = 4.5;
let total = 0;
let worst = 0;
for (let i = 0; i < Number(steps); i++) {
  input[13] = i === 1 ? Number(press) : 0;
  const began = performance.now();
  sim.step(input, true);
  const took = performance.now() - began;
  total += took;
  worst = Math.max(worst, took);
  if ((i + 1) % 150 === 0) {
    const state = sim.read();
    const bad = [state.goo, state.grains, state.bodies].some((a) => a.some((v) => !Number.isFinite(v)));
    console.log(`step ${i + 1}: ${(total / 150).toFixed(1)} ms mean, ${worst.toFixed(1)} worst, water ${state.waterCount}, grains ${state.grainCount}, goo ${state.gooCount}, iterations ${state.hud[5]}${bad ? ' NaN!' : ''}`);
    total = worst = 0;
  }
}
