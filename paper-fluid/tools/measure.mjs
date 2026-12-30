// Numbers for the report. Usage: node measure.mjs volume|steps|load|storm
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFluid } from '../web/bridge.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fluid = loadFluid(readFileSync(join(root, 'build/fluid.wasm')));
const METHODS = ['ST-FLIP', 'FLIP', 'APIC'];

function run({ scene, depth = 0.5, method = 0, rate = 30, seconds, drift = true, gate = false, waveEvery = 0, bare = false, visit }) {
  const sim = fluid.simulation();
  sim.load(scene, depth, false);
  const input = new Float32Array(24);
  input[16] = 1 / rate;
  input[17] = method;
  input[19] = 1;
  input[20] = drift ? 0 : 1;
  input[7] = gate ? 1 : 0;
  const steps = Math.round(seconds * rate);
  let out;
  let ms = 0;
  for (let n = 0; n < steps; n++) {
    input[5] = waveEvery && n % Math.round(waveEvery * rate) < rate / 3 ? 1 : 0;
    const began = performance.now();
    out = sim.step(input, true);
    ms += performance.now() - began;
    visit?.(out, n / rate);
  }
  return { out, ms: ms / steps };
}

/** Root mean square of each column top against its neighbours, in millimetres. */
function roughness({ particles, count }) {
  const h = 0.0625;
  const top = new Float32Array(48 * 28);
  for (let i = 0; i < count; i++) {
    const x = Math.min(47, Math.floor(particles[i * 6] / h));
    const z = Math.min(27, Math.floor(particles[i * 6 + 2] / h));
    top[z * 48 + x] = Math.max(top[z * 48 + x], particles[i * 6 + 1]);
  }
  let sum = 0;
  let n = 0;
  for (let z = 1; z < 27; z++) {
    for (let x = 1; x < 47; x++) {
      let mean = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) mean += top[(z + dz) * 48 + x + dx];
      sum += (top[z * 48 + x] - mean / 9) ** 2;
      n += 1;
    }
  }
  return Math.sqrt(sum / n) * 1000;
}

const mode = process.argv[2] ?? 'volume';
if (mode === 'volume') {
  for (const [name, options] of [
    ['calm pool with a wave each 10 s', { scene: 0, waveEvery: 10 }],
    ['same, drift correction off', { scene: 0, waveEvery: 10, drift: false }],
    ['dam break', { scene: 1, gate: true }],
  ]) {
    let worst = 0;
    let total = 0;
    let n = 0;
    const { out } = run({ ...options, seconds: 60, visit: (o) => { worst = Math.max(worst, o.hud[5]); total += o.hud[6]; n += 1; } });
    const h = out.hud;
    console.log(`${name}: particles ${h[0]}, volume loss after 60 s ${(100 - h[7] * 100).toFixed(2)}%, divergence mean ${(total / n).toExponential(1)} /s, max ${worst.toExponential(1)} /s, kinetic ${h[8].toFixed(1)} J, potential ${h[9].toFixed(0)} J, CG ${h[4]}`);
  }
} else if (mode === 'steps') {
  for (const rate of [60, 30, 20, 15, 10, 7.5]) {
    for (const method of [0, 1, 2]) {
      let peak = 0;
      let start = 0;
      let cfl = 0;
      let bad = false;
      const { out } = run({
        // Without the volume correction, so that the methods stand on their own.
        scene: 1, gate: true, method, rate, seconds: 8, drift: process.argv[3] === 'corrected', visit: (o) => {
          const energy = o.hud[8] + o.hud[9];
          if (!start) start = energy;
          peak = Math.max(peak, energy);
          cfl = Math.max(cfl, o.hud[12]);
          if (!Number.isFinite(energy)) bad = true;
        },
      });
      const h = out.hud;
      console.log(`dt 1/${rate} ${METHODS[method].padEnd(7)} max CFL ${cfl.toFixed(1)} energy peak ${(peak / start).toFixed(2)} end ${((h[8] + h[9]) / start).toFixed(2)} kinetic ${h[8].toFixed(0)} J volume ${(h[7] * 100).toFixed(1)}% roughness ${roughness(out).toFixed(1)} mm${bad ? ' NaN' : ''}`);
    }
  }
} else if (mode === 'load') {
  for (const depth of [0.3, 0.4, 0.5, 0.6, 0.7]) {
    const { out, ms } = run({ scene: 0, depth, seconds: 4, waveEvery: 2 });
    console.log(`depth ${depth}: particles ${out.hud[0]}, physics ${ms.toFixed(1)} ms per step`);
  }
} else {
  let high = 0;
  const { out } = run({ scene: 2, seconds: 25, visit: (o) => { for (let i = 0; i < o.count; i += 7) high = Math.max(high, o.particles[i * 6 + 1]); } });
  console.log(`storm: highest particle ${high.toFixed(2)} m, volume ${(out.hud[7] * 100).toFixed(1)}%`);
}
