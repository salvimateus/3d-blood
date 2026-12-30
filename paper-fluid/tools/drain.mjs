// Opens the drain and compares the exit speed with Torricelli as the level falls.
// Usage: node drain.mjs [seconds] [pumpAfter]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFluid } from '../web/bridge.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fluid = loadFluid(readFileSync(join(root, 'build/fluid.wasm')));
const [seconds = 40, pumpAfter = 0, depth = 0.45, scene = 0] = process.argv.slice(2).map(Number);
const sim = fluid.simulation();
sim.load(scene, depth, false);
const input = new Float32Array(24);
input[16] = 1 / 30;
input[19] = 1;
for (let i = 0; i < 30; i++) sim.step(input, true);
const start = sim.step(input, false).count;
input[21] = 1;
let ms = 0;
let window = [];
for (let n = 0; n < seconds * 30; n++) {
  if (pumpAfter && n === Math.round(pumpAfter * 30)) {
    input[22] = 1;
  }
  const began = performance.now();
  const o = sim.step(input, true);
  ms += performance.now() - began;
  input[21] = 0;
  input[22] = 0;
  const h = o.hud;
  // The level measured apart from the game: the highest particle in columns away from the port.
  let tops = 0;
  const columns = [[0.55, 0.35], [1.2, 0.35], [1.9, 0.35], [2.6, 0.35], [0.55, 0.85], [1.2, 0.85], [1.9, 0.85], [2.6, 0.85]];
  for (const [x, z] of columns) {
    let top = 0;
    for (let i = 0; i < o.count; i++) {
      if (Math.abs(o.particles[i * 6] - x) < 0.07 && Math.abs(o.particles[i * 6 + 2] - z) < 0.07) top = Math.max(top, o.particles[i * 6 + 1]);
    }
    tops += top + 0.0156;
  }
  const head = Math.max(0, tops / columns.length - 0.118);
  window.push([head, h[27], Math.sqrt(2 * 9.81 * head), h[26]]);
  if (n % 45 === 44) {
    const mean = (k) => window.reduce((a, b) => a + b[k], 0) / window.length;
    const [head, speed, ideal, flow] = [0, 1, 2, 3].map(mean);
    console.log(`t ${((n + 1) / 30).toFixed(1)}s particles ${h[0]} head ${head.toFixed(3)} m speed ${speed.toFixed(2)} torricelli ${ideal.toFixed(2)} (${ideal > 0 ? ((100 * (speed - ideal)) / ideal).toFixed(0) : '-'}%) flow ${(flow * 1000).toFixed(1)} l/s tub ${(h[30] * 1000).toFixed(0)} l spilled ${(h[31] * 1000).toFixed(0)} l pump ${h[32]} vol ${(h[7] * 100).toFixed(1)} ${(ms / (n + 1)).toFixed(0)} ms`);
    window = [];
  }
}
console.log(`start particles ${start}`);
