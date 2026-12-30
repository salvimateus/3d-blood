// Checks of the rules that Blood holds, run on the built WASM: `node tools/test.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'web/loader.js'), 'utf8').split('// One strip')[0];
const { loadWasm, lend } = new Function(`${source}; return { loadWasm, lend };`)();
const bytes = readFileSync(join(root, 'build/fire.wasm'));
const DT = 1 / 60;
const LOG = 0, WET_LOG = 1, ICE = 18;

function clearing() {
  const wasm = loadWasm(bytes);
  const sizes = lend(wasm, 10, Uint32Array);
  wasm.fire_sizes(...sizes.args);
  const [pieces, particles, sources, sourceFloats, drawnFloats] = sizes.view;
  const buffers = {
    input: lend(wasm, 9), probe: lend(wasm, pieces * 4), coarse: lend(wasm, 32 * 48 * 32 * 4), drawn: lend(wasm, pieces * drawnFloats),
    particles: lend(wasm, particles * 8), sources: lend(wasm, sources * sourceFloats), places: lend(wasm, pieces * 4), info: lend(wasm, 10),
    books: lend(wasm, 9, Float64Array), look: lend(wasm, pieces * 4), hand: lend(wasm, 3),
  };
  const world = wasm.fire_new();
  const air = (temperature) => {
    for (let k = 0; k < pieces; k++) buffers.probe.view.set([temperature, 0.23, 0, 0], k * 4);
    const coarse = buffers.coarse.view;
    for (let k = 0; k < coarse.length; k += 4) coarse[k] = temperature;
  };
  air(288);
  return {
    air,
    step(seconds, tool = 0, aim = null, from = [0, 1.5, 4]) {
      for (let n = 0; n < seconds / DT; n++) {
        buffers.input.view.set([DT, tool, aim ? 1 : 0, ...(aim ?? [0, -9, 0]), ...from]);
        const b = buffers;
        wasm.fire_step(world, ...b.input.args, ...b.probe.args, ...b.coarse.args, ...b.drawn.args, ...b.particles.args, ...b.sources.args, ...b.places.args, ...b.info.args);
      }
    },
    place(kind, x, z) { wasm.fire_command(world, 0, kind, x, z, ...buffers.hand.args); },
    look(material) {
      const n = wasm.fire_look(world, material, ...buffers.look.args);
      const v = buffers.look.view;
      return Array.from({ length: n }, (_, k) => ({ temp: v[k * 4], water: v[k * 4 + 1], volatile: v[k * 4 + 2], gone: v[k * 4 + 3] > 0 }));
    },
    books() {
      wasm.fire_ledger(world, ...buffers.books.args);
      const [poured, flying, ground, soaked, boiled, lost, melted, born, burnt] = buffers.books.view;
      return { poured, flying, ground, soaked, boiled, lost, melted, born, burnt };
    },
    fuelLeft: () => buffers.info.view[5],
    fuelStart: () => buffers.info.view[6],
  };
}

const balance = (b) => b.born + b.poured + b.melted - (b.flying + b.ground + b.soaked + b.boiled + b.lost);

test('water is neither made nor lost: hose, hot gas, steam and melting ice', () => {
  const c = clearing();
  c.step(3, 1, [0, 0.45, 0]);
  c.air(900);
  c.step(4, 0, [0, 0.4, 0]);
  c.air(288);
  c.step(3, 0, [1.9, 0.3, 1.0]);
  c.step(3, 1, [1.9, 0.3, 1.0]);
  const b = c.books();
  assert.ok(b.poured > 30, `poured ${b.poured}`);
  assert.ok(b.boiled > 0.5 && b.melted > 0.01, `boiled ${b.boiled}, melted ${b.melted}`);
  // Masses are stored in single precision.
  assert.ok(Math.abs(balance(b)) < 0.05, `books off by ${balance(b)} kg`);
  assert.ok(c.look(ICE)[0].volatile < 1);
});

test('wet wood lights later than dry wood under the same torch', () => {
  const lights = (kind) => {
    const c = clearing();
    c.place(kind, -4, -4);
    c.step(2);
    for (let t = 0; t < 60; t += 0.25) {
      c.step(0.25, 1, [-4, 0.1, -4]);
      if (c.look(kind).some((p) => Math.hypot(p.temp) > 0 && p.volatile < 0.99)) return t;
    }
    return Infinity;
  };
  const dry = lights(LOG);
  const wet = lights(WET_LOG);
  assert.ok(dry < 20, `dry wood lit after ${dry} s`);
  assert.ok(wet > dry * 1.5, `dry ${dry} s, wet ${wet} s`);
});

test('the fuel that leaves the pieces is the fuel that the books say was burnt', () => {
  const c = clearing();
  c.step(DT);
  const before = c.fuelStart();
  // Only the torch heats: hot air everywhere would also make the bottle vent, which is not burning.
  c.step(14, 1, [0, 0.45, 0]);
  const burnt = c.books().burnt;
  assert.ok(burnt > 0.05, `burnt ${burnt} kg`);
  const left = c.fuelLeft();
  // Pieces that are used up drop their last scraps, so the books may not exceed what left.
  assert.ok(burnt <= before - left + 0.01, `burnt ${burnt}, left the pile ${before - left}`);
  assert.ok(before - left - burnt < burnt * 0.02 + 0.05, `burnt ${burnt}, left the pile ${before - left}`);
});

test('water stops a piece from burning until it is dry again', () => {
  const c = clearing();
  c.step(5, 1, [0, 0.45, 0]);
  c.step(6, 0, [0, 0.45, 0]);
  const soaked = c.look(LOG).filter((p) => p.water > 0.05);
  assert.ok(soaked.length > 5, `${soaked.length} wet logs`);
  assert.ok(soaked.every((p) => p.temp < 420), 'a wet log stays below the boiling point and a little over');
});
