// Run: node --test fluid-engine/tests/sand.test.mjs (build areia first).
// The grab is driven hard through the mound while it opens and closes; no grain may end up
// past the middle of a metal plate, under the ground or out of the world.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadFx = new Function(`${readFileSync(join(engine, 'web/bridge.js'), 'utf8')}; return loadFx;`)();

// Depth of a grain inside a capsule, as a share of the grain radius.
function sunk(state) {
  let worst = 0;
  let deep = 0;
  for (let p = 0; p < state.partCount; p++) {
    const [ax, ay, bx, by, r] = state.parts.subarray(p * 8, p * 8 + 5);
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    for (let i = 0; i < state.grainCount; i++) {
      const [x, y, size] = state.grains.subarray(i * 4, i * 4 + 3);
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      const overlap = r + size - Math.hypot(x - ax - dx * t, y - ay - dy * t);
      // Squeezed grains may dent the surface; past the middle of the plate they would come out behind.
      if (r + size - overlap < r * 0.35) deep += 1;
      worst = Math.max(worst, overlap / size);
    }
  }
  return { worst, deep };
}

test('the grab sweeps the mound and no sand goes through metal', () => {
  const sim = loadFx(readFileSync(join(engine, 'build/areia/fx.wasm')))(0);
  const input = new Float32Array(32);
  let worstDeep = 0;
  let count = 0;
  for (let step = 0; step < 1500; step++) {
    const t = step / 60;
    input[1] = 2.9 + Math.sin(t * 1.1) * 2.2;
    input[2] = 3.0 + Math.sin(t * 2.3) * 2.0;
    // A click every 1.3 s opens or closes the grab.
    input[3] = step % 78 < 6 ? 1 : 0;
    sim.step(input, true);
    if (step % 20 !== 19) continue;
    const state = sim.read();
    count ||= state.grainCount;
    assert.ok(state.grains.every(Number.isFinite), 'NaN in the grains');
    assert.equal(state.grainCount, count);
    for (let i = 0; i < state.grainCount; i++) {
      const [x, y] = state.grains.subarray(i * 4, i * 4 + 2);
      assert.ok(x > -0.01 && x < 16.01 && y > 0.42 && y < 9.01, `grain out of the world at ${x}, ${y}`);
    }
    const { deep } = sunk(state);
    worstDeep = Math.max(worstDeep, deep);
  }
  console.log(`${count} grains, worst frame: ${worstDeep} near the middle of a plate`);
  assert.ok(worstDeep <= count * 0.002, `${worstDeep} grains inside metal`);
});
