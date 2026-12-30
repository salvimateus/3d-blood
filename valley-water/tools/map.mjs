// A top view of the run as a PNG: node tools/map.mjs <seconds> <out.png> [nx].
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { loadSolver } from './load.mjs';

const [seconds, out, size = 512] = process.argv.slice(2);
const nx = Number(size);
const nz = nx / 2;
const solver = loadSolver();
const parts = solver.strips(nx, nz, 1);
const bed = parts[0].bed();
for (let t = 0; t < Number(seconds); t += parts[0].sizes.dt) solver.step(parts, Math.min(1, t / 4));
const { state, stats } = solver.gather(parts, nx, nz);
console.log(stats);

const raw = Buffer.alloc((nx * 3 + 1) * nz);
for (let j = 0; j < nz; j++) {
  for (let i = 0; i < nx; i++) {
    const c = j * nx + i;
    const slope = i > 0 && j > 0 ? (bed[c] - bed[c - 1]) + (bed[c] - bed[c - nx]) : 0;
    const shade = Math.max(0.25, Math.min(1.3, 0.8 + slope * 0.9));
    let rgb = [60 + bed[c] * 6, 70 + bed[c] * 5, 50 + bed[c] * 4].map((v) => v * shade);
    const h = state[c * 4];
    if (h > 0.01) {
      const foam = state[c * 4 + 3];
      const a = Math.min(1, 0.5 + h * 0.3);
      rgb = rgb.map((v, k) => v * (1 - a) + ([40, 130, 220][k] * (1 - foam) + 255 * foam) * a);
    }
    rgb.forEach((v, k) => { raw[j * (nx * 3 + 1) + 1 + i * 3 + k] = Math.max(0, Math.min(255, v)); });
  }
}
const chunk = (type, data) => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(nx, 0);
header.writeUInt32BE(nz, 4);
header.set([8, 2, 0, 0, 0], 8);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
