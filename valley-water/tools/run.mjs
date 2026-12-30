// Runs the solver in Node, in one or more strips: node tools/run.mjs [nx] [seconds] [strips].
// Prints the volume, the flow, the front and the time per step.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadSolver } from './load.mjs';

const [nx = 512, seconds = 90, strips = 1] = process.argv.slice(2).map(Number);
const solver = loadSolver();
const nz = nx / 2;
const parts = solver.strips(nx, nz, strips);
const { dt } = parts[0].sizes;
const steps = Math.round(seconds / dt);
let busy = 0;
const began = performance.now();
for (let n = 1; n <= steps; n++) {
  const t = performance.now();
  solver.step(parts, Math.min(1, n * dt / 4));
  busy += performance.now() - t;
  if (n % Math.round(10 / dt) === 0 || n === steps) {
    const all = solver.gather(parts, nx, nz);
    const s = all.stats;
    let front = 0;
    for (let c = 0; c < nx * nz; c++) if (all.state[c * 4] > 0.02) front = Math.max(front, c % nx);
    console.log(`t=${(n * dt).toFixed(0)} total=${s.total.toFixed(1)} upper=${s.upper.toFixed(0)} lower=${s.lower.toFixed(0)} air=${s.air.toFixed(1)} gate=${(s.gate / 10).toFixed(1)}m3/s fall=${(s.fall / 10).toFixed(1)}m3/s vmax=${s.speed.toFixed(1)} hmin=${s.least} nan=${s.bad} tiles=${s.tiles} front=${(front * 220 / nx).toFixed(0)}m ${(busy / n).toFixed(2)}ms/step`);
  }
}
console.log(`wall ${((performance.now() - began) / 1000).toFixed(1)}s for ${seconds}s, dt=${(dt * 1000).toFixed(2)}ms`);
const all = solver.gather(parts, nx, nz);
writeFileSync('/tmp/claude-1000/s/093289611505/scratchpad/valley-state.bin', Buffer.from(all.state.buffer));
