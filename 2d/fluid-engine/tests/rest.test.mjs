// Run: node --test fluid-engine/tests/rest.test.mjs (build the four games first).
// What lies on dry ground with nothing touching it stays where it is.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadFx = new Function(`${readFileSync(join(engine, 'web/bridge.js'), 'utf8')}; return loadFx;`)();

// Positions of the chosen bodies after a settle time and 20 s later.
function drift(game, pick) {
  const sim = loadFx(readFileSync(join(engine, `build/${game}/fx.wasm`)))(0);
  const input = new Float32Array(32);
  const run = (steps) => {
    for (let i = 0; i < steps; i++) sim.step(input, true);
    const state = sim.read();
    const found = [];
    for (let b = 0; b < state.bodyCount; b++) {
      const [kind, x, y] = state.bodies.subarray(b * 8, b * 8 + 3);
      if (pick(kind, x, y)) found.push({ b, kind, x, y });
    }
    return { state, found };
  };
  const early = run(180).found;
  const { state } = run(1200);
  return early.map(({ b, kind, x, y }) => {
    const moved = Math.hypot(state.bodies[b * 8 + 1] - x, state.bodies[b * 8 + 2] - y);
    return { kind, x: +x.toFixed(2), y: +y.toFixed(2), moved: +moved.toFixed(3) };
  });
}

test('keys and junk of the sewer do not creep', () => {
  // What lies near the start is inside the puddle of the creature, so it is left out.
  const moved = drift('slime', (kind, x) => kind >= 20 && x > 4);
  console.log(moved);
  assert.equal(moved.length, 5);
  for (const item of moved) assert.ok(item.moved < 0.01, `body ${item.kind} moved ${item.moved} m`);
});

test('the pail and the candy of the dig site do not creep', () => {
  const moved = drift('areia', (kind) => kind === 6 || kind >= 11);
  const worst = Math.max(...moved.map((m) => m.moved));
  console.log(`areia: ${moved.length} bodies, worst ${worst} m`);
  assert.ok(worst < 0.03, `something moved ${worst} m`);
});
