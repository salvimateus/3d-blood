// The solver checks that matter: node tools/test.mjs (build first). About a minute.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSolver } from './load.mjs';

const solver = loadSolver();
const NX = 512;
const NZ = 256;

function run(parts, seconds, gate, each) {
  const steps = Math.round(seconds / parts[0].sizes.dt);
  for (let n = 1; n <= steps; n++) {
    solver.step(parts, gate(n * parts[0].sizes.dt, n));
    each?.(n);
  }
}
const read = (parts) => solver.gather(parts, NX, NZ);
const open = (t) => Math.min(1, t / 3.3);

test('a lake at rest over an uneven bed stays still', () => {
  const parts = solver.strips(NX, NZ, 1);
  const before = read(parts);
  run(parts, 60, () => 0);
  const after = read(parts);
  let speed = 0;
  let moved = 0;
  for (let c = 0; c < NX * NZ; c++) {
    speed = Math.max(speed, Math.abs(after.state[c * 4 + 1]), Math.abs(after.state[c * 4 + 2]));
    moved = Math.max(moved, Math.abs(after.state[c * 4] - before.state[c * 4]));
  }
  console.log(`  rest: top speed ${speed.toExponential(1)} m/s, depth change ${moved.toExponential(1)} m`);
  assert.ok(speed < 1e-3);
  assert.ok(moved < 1e-3);
});

test('the volume stays within 0.1% through a full run, with the water arriving below', () => {
  const parts = solver.strips(NX, NZ, 1);
  const start = read(parts).stats.total;
  let worst = 0;
  let stats;
  const every = Math.round(5 / parts[0].sizes.dt);
  run(parts, 240, open, (n) => {
    if (n % every) return;
    stats = read(parts).stats;
    worst = Math.max(worst, Math.abs(stats.total - start) / start);
    assert.equal(stats.bad, 0);
    assert.ok(stats.least >= 0, `negative depth ${stats.least}`);
  });
  console.log(`  volume ${start.toFixed(1)} m3, worst error ${(worst * 100).toFixed(4)}%, upper ${stats.upper.toFixed(0)}, lower ${stats.lower.toFixed(0)}`);
  assert.ok(worst < 0.001);
  assert.ok(stats.lower > 0.35 * start, 'the lower lake did not fill');
});

test('a gate that snaps open and shut, with rocks that come and go, breaks nothing', () => {
  const parts = solver.strips(NX, NZ, 1);
  const start = read(parts).stats.total;
  const every = Math.round(0.7 / parts[0].sizes.dt);
  const rocks = new Float32Array([70, 17.8, 44, 1.6, 1.4, 1.6, 4242, 57, 20.5, 54.4, 2.5, 2.5, 2.5, 4242, 98, 14, 61, 2, 1.8, 2, 4242]);
  let k = 0;
  run(parts, 90, (t) => (Math.floor(t / 0.7) % 2 ? 0 : 1), (n) => {
    if (n % every) return;
    k += 1;
    for (const part of parts) part.rocks(rocks.subarray(0, 7 * (k % 4)));
    const { stats } = read(parts);
    assert.equal(stats.bad, 0);
    assert.ok(stats.least >= 0, `negative depth ${stats.least}`);
    assert.ok(Math.abs(stats.total - start) / start < 0.001);
    assert.ok(stats.speed <= 16);
  });
});

test('strips that trade their borders give the same water as one piece', () => {
  const one = solver.strips(NX, NZ, 1);
  const four = solver.strips(NX, NZ, 4);
  run(one, 40, open);
  run(four, 40, open);
  const a = read(one).state;
  const b = read(four).state;
  let worst = 0;
  for (let c = 0; c < NX * NZ; c++) worst = Math.max(worst, Math.abs(a[c * 4] - b[c * 4]));
  console.log(`  strips: largest depth difference ${worst.toExponential(1)} m`);
  assert.ok(worst < 1e-3);
});
