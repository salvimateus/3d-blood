// Run: node --test fluid-engine/tests/fogo.test.mjs (build fogo first).
// Fire needs fuel and oxygen, wet wood lights later, water is accounted for, nothing turns into NaN.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadFx = new Function(`${readFileSync(join(engine, 'web/bridge.js'), 'utf8')}; return loadFx;`)();

const MATCH = 50;
const CO2 = 42;
const BUCKET = 40;

function scene(level) {
  const sim = loadFx(readFileSync(join(engine, 'build/fogo/fx.wasm')))(level);
  const input = new Float32Array(32);
  const run = (seconds, item = 0, x = 8, y = 4, hold = false, press = 0) => {
    for (let i = 0; i < seconds * 60; i++) {
      input[1] = x;
      input[2] = y;
      input[3] = hold ? 1 : 0;
      input[13] = i === 0 ? press : 0;
      input[16] = item;
      sim.step(input, true);
    }
    return sim.read();
  };
  return { run };
}
// The last part placed: its char share and heat.
const last = (state) => {
  const o = (state.partCount - 1) * 8;
  const code = state.parts[o + 6];
  return { charred: code - Math.floor(code / 2) * 2, heat: state.parts[o + 7] };
};

test('wet wood lights later than dry wood', () => {
  const lit = (item) => {
    const { run } = scene(1);
    run(1 / 60, item, 8, 2, true);
    run(1.5);
    for (let half = 1; half <= 60; half++) {
      const state = run(0.5, MATCH, 8, 1.86, true);
      if (last(state).charred > 0.01) return half / 2;
    }
    return Infinity;
  };
  const dry = lit(4);
  const wet = lit(5);
  console.log(`dry wood chars after ${dry} s of match, wet wood after ${wet} s`);
  assert.ok(dry < 20, 'dry wood never lit');
  assert.ok(wet > dry * 1.5, 'water did not delay the wood');
});

test('a fire with no oxygen stops', () => {
  const { run } = scene(1);
  run(1 / 60, 1, 8, 2.1, true);
  run(1.5);
  run(2, MATCH, 8, 1.95, true);
  const burning = run(2).hud[17];
  const choked = run(4, CO2, 8, 2.1, true).hud[17];
  console.log(`straw burning ${burning.toFixed(3)}, under CO2 ${choked.toFixed(3)}`);
  assert.ok(burning > 0.05, 'the straw did not burn');
  assert.ok(choked < burning * 0.1, 'the CO2 did not stop it');
});

// Pieces that still give fuel.
const burning = (state) => state.hud[41];

test('a bucket puts out the burning sofa, and water on burning oil flares it', () => {
  const house = scene(0);
  house.run(1 / 60, 0, 8, 4, false, 8);
  house.run(3, MATCH, 11.2, 0.95, true);
  house.run(5);
  const before = house.run(1).hud[17];
  house.run(0.05, BUCKET, 11.2, 1.8, true);
  const after = house.run(5, 0, 11.2, 1.8);
  console.log(`sofa fire ${before.toFixed(3)} -> ${after.hud[17].toFixed(3)}`);
  // The fireplace and the candle burn on, and count in the whole house figure.
  assert.ok(after.hud[17] < before * 0.35 && after.hud[17] < 0.06, 'the bucket did not put it out');

  const kitchen = scene(0);
  kitchen.run(1 / 60, 0, 8, 4, false, 8);
  kitchen.run(0.2, 0, 8, 4, false, 2);
  const calm = kitchen.run(9).hud[17];
  kitchen.run(0.05, BUCKET, 5.35, 2.2, true);
  let peak = 0;
  for (let i = 0; i < 12; i++) peak = Math.max(peak, kitchen.run(0.25, 0, 5.35, 2.2).hud[17]);
  console.log(`stove fire ${calm.toFixed(3)}, after water on the oil ${peak.toFixed(3)}`);
  assert.ok(peak > calm * 4, 'water on hot oil did not flare');
});

test('fuel and water are accounted for, with no NaN in a rough run', () => {
  const { run } = scene(0);
  run(5, 0, 8, 4, false, 4);
  run(4, BUCKET, 3, 4.6, true);
  run(3, 51, 4, 4.4, true);
  run(2, 53, 11, 7.5, true);
  run(3, 30, 9.3, 2.4, true);
  run(6, 0, 8, 4, false, 4);
  const state = run(8, 41, 9.5, 2.2, true);
  for (const name of ['bodies', 'parts', 'hud', 'gasA', 'gasB']) assert.ok(state[name].every(Number.isFinite), `NaN in ${name}`);
  const [fuelIn, fuelBurnt] = [state.hud[35], state.hud[36]];
  console.log(`fuel in ${fuelIn.toFixed(0)}, burnt ${fuelBurnt.toFixed(0)}`);
  assert.ok(fuelBurnt > 1 && fuelBurnt <= fuelIn * 1.02, 'more fuel burnt than was given off');
  const [emitted, boiled, soaked, burnt, drained] = state.hud.subarray(26, 31);
  const accounted = state.waterCount + boiled + soaked + burnt + drained;
  console.log(`drops ${emitted}: alive ${state.waterCount}, steam ${boiled}, soaked ${soaked}, burnt ${burnt}, drained ${drained}`);
  assert.equal(accounted, emitted);
});
