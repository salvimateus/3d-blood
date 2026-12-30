// Run: node --test fluid-engine/tests/grab.test.mjs (build areia first).
// The closed grab must keep its load through a fast swing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadFx = new Function(`${readFileSync(join(engine, 'web/bridge.js'), 'utf8')}; return loadFx;`)();

// Grains and candies inside the closed jaws, seen from their hinge.
function load(state) {
  const x = (state.bodies[3 * 8 + 1] + state.bodies[4 * 8 + 1]) / 2;
  const y = state.bodies[3 * 8 + 2];
  const inside = (px, py) => {
    const a = Math.abs(px - x);
    const dy = py - y;
    return a < 0.51 && dy < 0 - a * 0.34 && dy > -0.77 + a * 0.38;
  };
  let sand = 0;
  let candy = 0;
  for (let i = 0; i < state.grainCount; i++) if (inside(state.grains[i * 4], state.grains[i * 4 + 1])) sand++;
  for (let b = 8; b < state.bodyCount; b++) if (inside(state.bodies[b * 8 + 1], state.bodies[b * 8 + 2])) candy++;
  return { sand, candy };
}

test('a fast swing keeps the sand and the candy in the closed grab', () => {
  const sim = loadFx(readFileSync(join(engine, 'build/areia/fx.wasm')))(0);
  const input = new Float32Array(32);
  const run = (seconds, x, y, click = false) => {
    for (let i = 0; i < seconds * 60; i++) {
      input[1] = x + (i % 2) * 0.002;
      input[2] = y;
      input[3] = click && i < 4 ? 1 : 0;
      sim.step(input, true);
    }
    return sim.read();
  };
  run(2.5, 2.6, 4.6);
  run(1, 2.6, 4.6, true);
  run(3, 2.6, 1.45);
  run(1.2, 2.6, 1.45, true);
  const lifted = load(run(2.5, 5.25, 5.25));
  const swung = load(run(1.8, 9.6, 5.3));
  const arrived = load(run(1.5, 9.6, 5.3));
  console.log('lifted', lifted, 'swung', swung, 'arrived', arrived);
  assert.ok(lifted.sand > 500, 'the grab took almost nothing');
  assert.ok(arrived.sand >= lifted.sand * 0.9, `${arrived.sand} of ${lifted.sand} grains left`);
  assert.equal(arrived.candy, lifted.candy);
});
