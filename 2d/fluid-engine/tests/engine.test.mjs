// Run: node --test fluid-engine/tests/engine.test.mjs (build vale, aquario and slime first).
// Water keeps its volume, comes to rest and stays out of walls; nothing turns into NaN.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadFx = new Function(`${readFileSync(join(engine, 'web/bridge.js'), 'utf8')}; return loadFx;`)();
const load = (game) => loadFx(readFileSync(join(engine, `build/${game}/fx.wasm`)))(0);

function points(state) {
  const out = [];
  for (let i = 0; i < state.waterCount; i++) {
    const packed = state.water[i * 2];
    out.push([((packed & 0xffff) / 65535) * 16, ((packed >>> 16) / 65535) * 9]);
  }
  return out;
}

function speed(state) {
  let sum = 0;
  for (let i = 0; i < state.waterCount; i++) {
    const packed = state.water[i * 2 + 1];
    sum += Math.hypot(((packed & 0xff) - 128) / 8, (((packed >> 8) & 0xff) - 128) / 8);
  }
  return sum / state.waterCount;
}

test('the tank keeps its water, stays flat and holds it behind the glass', () => {
  const sim = load('aquario');
  const input = new Float32Array(32);
  const run = (steps) => {
    for (let i = 0; i < steps; i++) sim.step(input, true);
    return sim.read();
  };
  const early = run(60);
  const late = run(600);
  assert.equal(late.waterCount, early.waterCount, 'water left a closed tank');
  const inTank = points(late).filter(([x, y]) => x > 0.88 && x < 15.12 && y > 0.98);
  assert.equal(inTank.length, late.waterCount, 'water inside or behind a wall');
  // The surface: the highest particle of each column, away from the floating toys.
  const top = new Map();
  for (const [x, y] of inTank) top.set(Math.floor(x), Math.max(top.get(Math.floor(x)) ?? 0, y));
  const heights = [...top.values()].sort((a, b) => a - b);
  const spread = heights[Math.floor(heights.length * 0.75)] - heights[Math.floor(heights.length * 0.25)];
  console.log(`water ${late.waterCount}, mean speed ${speed(late).toFixed(3)} m/s, surface spread ${spread.toFixed(3)} m`);
  assert.ok(spread < 0.15, 'the surface did not come to rest flat');
});

test('the valley and the slug survive a rough run with no NaN', () => {
  for (const [game, press] of [['vale', 1], ['slime', 2]]) {
    const sim = load(game);
    const input = new Float32Array(32);
    for (let step = 0; step < 900; step++) {
      input[1] = 8 + Math.sin(step * 0.031) * 7.5;
      input[2] = 4.5 + Math.sin(step * 0.047) * 4;
      input[3] = step % 200 < 120 ? 1 : 0;
      input[5] = game === 'vale' ? Math.floor(step / 180) % 5 : 0;
      input[13] = step % 240 === 5 ? press : 0;
      input[14] = 0.3;
      sim.step(input, true);
    }
    const state = sim.read();
    for (const name of ['bodies', 'parts', 'goo', 'hud']) assert.ok(state[name].every(Number.isFinite), `${game}: NaN in ${name}`);
    for (let i = 0; i < state.gooCount; i++) {
      const [x, y] = state.goo.subarray(i * 4, i * 4 + 2);
      assert.ok(x > -0.1 && x < 16.1 && y > -0.1 && y < 9.1, `goo out of the world at ${x}, ${y}`);
    }
    console.log(`${game}: water ${state.waterCount}, goo ${state.gooCount}`);
  }
});
