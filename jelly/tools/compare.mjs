// Runs the comparison experiments in Node on the built module and prints tables. Usage: node tools/compare.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { loadJelly } = new Function(`${readFileSync(join(root, 'web/bridge.js'), 'utf8')}; return { loadJelly };`)();
const bytes = readFileSync(join(root, 'build/jelly.wasm'));

// A fresh instance for each run, so that memory does not carry over.
function bench(kind, method, iterations, value = 0, stiffness = 1, frames = 0) {
  const jelly = loadJelly(bytes);
  const out = jelly.alloc(8);
  const started = performance.now();
  jelly.wasm.jelly_bench(kind, method, iterations, value, stiffness, frames, ...out);
  return { out: Array.from(jelly.f32(out)), ms: performance.now() - started };
}

const METHODS = ['AVBD', 'XPBD'];
const table = (title, header, rows) => {
  console.log(`\n${title}\n\n| ${header.join(' | ')} |\n|${header.map(() => '---').join('|')}|`);
  for (const row of rows) console.log(`| ${row.join(' | ')} |`);
};
const only = process.argv[2];
const ITERATIONS = [1, 2, 5, 10, 20, 50];

if (!only || only === 'convergence') {
  for (const stiffness of [1, 30]) {
    table(`Error left after one step, relative to the initial guess (stiffness x${stiffness}, mu ${55 * stiffness})`, ['iterations', ...METHODS],
      ITERATIONS.map((n) => [n, ...METHODS.map((_, m) => bench(0, m, n, 0, stiffness).out[1].toExponential(2))]));
  }
}
if (!only || only === 'mass') {
  for (const [mass, scale] of [[2, 4], [10, 4], [40, 16]]) {
    table(`Block of ${mass} kg on the soft cube (mu ${32 * scale}): height of its bottom face / deepest vertex inside it / smallest element volume, after 4 s`,
      ['iterations', ...METHODS], [1, 2, 5, 10, 20].map((n) => [n, ...METHODS.map((_, m) => {
        const { out } = bench(1, m, n, mass, scale, 240);
        return out[3] ? `${out[0].toFixed(2)} / ${out[1].toFixed(2)} / ${out[2].toFixed(2)}` : 'NaN';
      })]));
  }
}
if (!only || only === 'stiffness') {
  for (const ratio of [100, 10000]) {
    table(`Stiff cube on a soft cube, stiffness ratio ${ratio}: height of the upper center / height of the upper cube over rest / smallest volume`,
      ['iterations', 'AVBD', 'AVBD without ramping', 'XPBD'], [1, 2, 5, 10, 20].map((n) => [n, ...[[0, 1], [0, 0], [1, 0]].map(([m, ramp]) => {
        const { out } = bench(2, m, n, ratio, ramp, 240);
        return out[3] ? `${out[0].toFixed(2)} / ${out[1].toFixed(2)} / ${out[2].toFixed(2)}` : 'NaN';
      })]));
  }
}
if (!only || only === 'time') {
  table('Time per substep in Node, opening scene (2 substeps x 5 iterations)', ['lattice cell', 'tetrahedra', 'vertices', ...METHODS.map((m) => `${m} ms`)],
    [0.3, 0.21, 0.17, 0.14].map((cell) => {
      const runs = METHODS.map((_, m) => bench(3, m, 5, cell, 1, 120));
      return [cell, runs[0].out[0], runs[0].out[1], ...runs.map((r) => (r.ms / 240).toFixed(2))];
    }));
}
