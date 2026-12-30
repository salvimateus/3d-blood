// The solver in Node, with the same bridge and the same halo exchange as the workers.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function loadSolver() {
  const bridge = new Function(`${readFileSync(join(root, 'web/bridge.js'), 'utf8')}\nreturn { loadWasm, createStrip, lend };`)();
  const bytes = readFileSync(join(root, 'build/valley.wasm'));
  return {
    strips(nx, nz, count) {
      return Array.from({ length: count }, (_, k) =>
        bridge.createStrip(bridge.loadWasm(bytes), nx, nz, Math.round(nz * k / count), Math.round(nz * (k + 1) / count)));
    },
    step(parts, gate) {
      for (let k = 0; k + 1 < parts.length; k++) {
        const down = parts[k].pack(true);
        const up = parts[k + 1].pack(false);
        parts[k].unpack(true, up);
        parts[k + 1].unpack(false, down);
      }
      for (const part of parts) part.step(gate);
    },
    gather(parts, nx, nz) {
      const state = new Float32Array(nx * nz * 4);
      const extra = new Float32Array(nx * nz * 2);
      const stats = { total: 0, upper: 0, lower: 0, air: 0, gate: 0, fall: 0, speed: 0, least: 0, bad: 0, tiles: 0 };
      let row = 0;
      for (const part of parts) {
        const s = part.snapshot();
        state.set(s.state, row * nx * 4);
        extra.set(s.extra, row * nx * 2);
        row += part.cells / nx;
        const [total, upper, lower, air, gate, fall, speed, least, bad, tiles] = s.stats;
        stats.total += total; stats.upper += upper; stats.lower += lower; stats.air += air;
        stats.gate += gate; stats.fall += fall; stats.bad += bad; stats.tiles += tiles;
        stats.speed = Math.max(stats.speed, speed);
        stats.least = Math.min(stats.least, least);
      }
      return { state, extra, stats };
    },
  };
}
