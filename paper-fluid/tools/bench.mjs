// Times the physics step and the surface builder of the built WASM. Usage: node bench.mjs [scene] [depth] [steps]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFluid } from '../web/bridge.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [scene = 0, depth = 0.5, steps = 90] = process.argv.slice(2).map(Number);
const fluid = loadFluid(readFileSync(join(root, 'build/fluid.wasm')));
const sim = fluid.simulation();
const mesher = fluid.mesher();
sim.load(scene, depth, false);
const input = new Float32Array(24);
input[16] = 1 / 30;
input[19] = 1;
let physics = 0;
let surface = 0;
let out;
let mesh;
for (let n = 0; n < steps; n++) {
  let t = performance.now();
  out = sim.step(input, true);
  physics += performance.now() - t;
  t = performance.now();
  mesh = mesher.build(out.particles, out.count, 0, 0.7);
  surface += performance.now() - t;
  if (n % 30 === 29) {
    const h = out.hud;
    console.log(`step ${n + 1}: particles ${h[0]} cells ${h[16]} cg ${h[4]} div ${h[5].toFixed(4)}/${h[6].toFixed(5)} 1/s volume ${(h[7] * 100).toFixed(2)}% (${h[20].toFixed(3)} m3) E ${(h[8] + h[9]).toFixed(1)} J cfl ${h[12].toFixed(2)}`);
  }
}
console.log(`physics ${(physics / steps).toFixed(1)} ms/step, surface ${(surface / steps).toFixed(1)} ms, vertices ${mesh.vertexCount}, triangles ${mesh.indexCount / 3}, drops ${mesh.dropCount}`);
