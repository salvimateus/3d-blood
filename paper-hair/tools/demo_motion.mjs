// Writes a motion file for the film export: a head shake with a side wind.
// usage: node tools/demo_motion.mjs out.json [frames] [style]
import { writeFileSync } from 'node:fs';

const [out = 'motion.json', frames = '10', style = '0'] = process.argv.slice(2);
const pivot = [0, -0.095, -0.018];

/// The head transform of a yaw and a roll about the neck: three columns, then the translation.
function head(yaw, roll) {
  const [sy, cy, sr, cr] = [Math.sin(yaw), Math.cos(yaw), Math.sin(roll), Math.cos(roll)];
  const columns = [
    [cy * cr, sr, -sy * cr],
    [-cy * sr, cr, sy * sr],
    [sy, 0, cy],
  ];
  const moved = [0, 1, 2].map((i) => pivot[i] - (columns[0][i] * pivot[0] + columns[1][i] * pivot[1] + columns[2][i] * pivot[2]));
  return [...columns.flat(), ...moved];
}

const list = Array.from({ length: +frames }, (_, i) => {
  const t = i / 24;
  const ramp = Math.min(1, t * 4);
  return {
    head: head(0.55 * ramp * Math.sin(t * 2 * Math.PI * 1.75), 0.17 * ramp * Math.sin(t * 2 * Math.PI * 1.75 + 1.4)),
    wind: [1.5 * ramp, 0, -0.4 * ramp],
    colliders: [],
  };
});
writeFileSync(out, JSON.stringify({ fps: 24, substeps: 5, style: +style, frames: list }));
console.log(`${out}: ${list.length} frames`);
