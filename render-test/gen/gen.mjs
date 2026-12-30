// Writes the shared scene (scene/static.bin, scene/anim_NN.bin, scene/scene.json) for both renderers.
// Units: metres, +Y up, camera looks towards -Z. Deterministic.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'scene');
mkdirSync(out, { recursive: true });

const FRAMES = 10;
const FPS = 24;
const STRANDS = 50000;
const POINTS = 14;

let seed = 12345;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const hash = (x, y, z) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (p) => {
  const i = p.map(Math.floor);
  const f = p.map((v, k) => { const t = v - i[k]; return t * t * (3 - 2 * t); });
  const h = (a, b, c) => hash(i[0] + a, i[1] + b, i[2] + c);
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f[0]), mix(h(0, 1, 0), h(1, 1, 0), f[0]), f[1]),
    mix(mix(h(0, 0, 1), h(1, 0, 1), f[0]), mix(h(0, 1, 1), h(1, 1, 1), f[0]), f[1]), f[2]);
};
const fbm = (p, octaves) => {
  let s = 0, a = 0.5, q = p;
  for (let k = 0; k < octaves; k++) { s += a * noise(q); q = mul(q, 2.13); a *= 0.5; }
  return s;
};

// Meshes ------------------------------------------------------------------------------------------
const mesh = () => ({ pos: [], nrm: [], col: [], idx: [] });

/// A grid over (u, v) in [0,1]; `shape` returns a position.
function grid(m, cols, rows, shape, flip = false) {
  const first = m.pos.length / 3;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) m.pos.push(...shape(c / cols, r / rows));
  const w = cols + 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = first + r * w + c, b = a + 1, d = a + w, e = d + 1;
    if (flip) m.idx.push(a, d, b, b, d, e);
    else m.idx.push(a, b, d, b, e, d);
  }
}

/// Area-weighted normals, shared between vertices at the same position (closes seams and poles).
function normals(m) {
  const key = (i) => `${Math.round(m.pos[3 * i] * 1e5)},${Math.round(m.pos[3 * i + 1] * 1e5)},${Math.round(m.pos[3 * i + 2] * 1e5)}`;
  const n = m.pos.length / 3;
  const keys = Array.from({ length: n }, (_, i) => key(i));
  const sum = new Map();
  const at = (i) => [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]];
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    const f = cross(sub(at(b), at(a)), sub(at(c), at(a)));
    for (const v of [a, b, c]) sum.set(keys[v], add(sum.get(keys[v]) ?? [0, 0, 0], f));
  }
  m.nrm = [];
  for (let i = 0; i < n; i++) m.nrm.push(...unit(sum.get(keys[i]) ?? [0, 1, 0]));
}

const TAU = Math.PI * 2;

// Head and body -----------------------------------------------------------------------------------
const HEAD = { c: [-0.04, 1.625, 0.0], r: [0.092, 0.122, 0.108], yaw: -0.55 };
const turn = (p, a) => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)];
const bump = (d, c, width, height) => height * Math.exp(-((len(sub(d, unit(c))) / width) ** 2));

/// Head surface in the direction `d` of its own space, where +Z is the face.
function headLocal(d) {
  const e = [d[0] * HEAD.r[0], d[1] * HEAD.r[1], d[2] * HEAD.r[2]];
  let k = 1;
  k += bump(d, [0, -0.13, 1], 0.13, 0.2) + bump(d, [0, 0.03, 1], 0.11, 0.09); // nose
  k += bump(d, [0.33, 0.12, 0.92], 0.17, -0.11) + bump(d, [-0.33, 0.12, 0.92], 0.17, -0.11); // eyes
  k += bump(d, [0.3, 0.29, 0.9], 0.2, 0.05) + bump(d, [-0.3, 0.29, 0.9], 0.2, 0.05); // brow
  k += bump(d, [0, -0.45, 0.9], 0.16, 0.045) - bump(d, [0, -0.36, 0.93], 0.09, 0.05); // lips
  k += bump(d, [0, -0.72, 0.7], 0.3, 0.1); // chin
  k += bump(d, [0.98, -0.05, -0.05], 0.14, 0.16) + bump(d, [-0.98, -0.05, -0.05], 0.14, 0.16); // ears
  const p = mul(e, k);
  if (d[1] < -0.3) p[0] *= 1 - 0.22 * smooth(-0.3, -0.95, d[1]); // jaw narrows
  return p;
}
const headPoint = (d) => add(turn(headLocal(d), HEAD.yaw), HEAD.c);

function buildSkin() {
  const m = mesh();
  grid(m, 192, 144, (u, v) => {
    const a = u * TAU, b = v * Math.PI;
    return headPoint([Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]);
  }, true);
  // Neck, shoulders and chest as one lofted form: [height, half width, half depth, z].
  const rings = [
    [0.55, 0.175, 0.11, -0.01], [0.78, 0.16, 0.105, -0.01], [0.98, 0.17, 0.112, -0.005], [1.16, 0.215, 0.135, 0.005],
    [1.28, 0.232, 0.13, 0.0], [1.37, 0.235, 0.11, -0.01], [1.43, 0.175, 0.09, -0.015], [1.475, 0.092, 0.075, -0.012],
    [1.52, 0.062, 0.064, -0.008], [1.575, 0.058, 0.062, -0.004], [1.62, 0.052, 0.056, -0.004],
  ];
  const ring = (v) => {
    const s = v * (rings.length - 1), i = Math.min(Math.floor(s), rings.length - 2), t = s - i;
    return [0, 1, 2, 3].map((k) => {
      const p0 = rings[Math.max(i - 1, 0)][k], p1 = rings[i][k], p2 = rings[i + 1][k], p3 = rings[Math.min(i + 2, rings.length - 1)][k];
      return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    });
  };
  grid(m, 192, 200, (u, v) => {
    const [y, w, d, z] = ring(v);
    const a = u * TAU, c = Math.sin(a), s = Math.cos(a);
    const se = (x) => Math.sign(x) * Math.abs(x) ** 0.8;
    let r = 1;
    const front = Math.max(s, 0);
    r += 0.09 * front * Math.exp(-(((y - 1.25) / 0.06) ** 2)) * Math.exp(-(((Math.abs(c) - 0.45) / 0.3) ** 2)); // chest
    r -= 0.035 * front * Math.exp(-((c / 0.07) ** 2)) * smooth(0.9, 1.1, y) * (1 - smooth(1.33, 1.4, y)); // sternum
    r += 0.05 * front * Math.exp(-(((y - 1.385) / 0.012) ** 2)) * smooth(0.05, 0.25, Math.abs(c)); // collarbone
    return [-0.02 + se(c) * w * r, y, z + se(s) * d * r];
  });
  // Upper arms and shoulders.
  for (const side of [-1, 1]) {
    const path = [[side * 0.17, 1.37, -0.015], [side * 0.255, 1.3, -0.005], [side * 0.29, 1.14, 0.01], [side * 0.31, 0.96, 0.04], [side * 0.32, 0.74, 0.08]];
    const radius = [0.072, 0.074, 0.055, 0.046, 0.036];
    grid(m, 64, 96, (u, v) => {
      const s = v * (path.length - 1), i = Math.min(Math.floor(s), path.length - 2), t = s - i;
      const at = (k) => path[clamp(k, 0, path.length - 1)];
      const cr = (k) => 0.5 * (2 * at(i)[k] + (at(i + 1)[k] - at(i - 1)[k]) * t + (2 * at(i - 1)[k] - 5 * at(i)[k] + 4 * at(i + 1)[k] - at(i + 2)[k]) * t * t + (3 * at(i)[k] - at(i - 1)[k] - 3 * at(i + 1)[k] + at(i + 2)[k]) * t * t * t);
      const c = [cr(0), cr(1), cr(2)];
      const dir = unit(sub(at(i + 1), at(i)));
      const x = unit(cross(dir, [0, 0, 1])), y = cross(dir, x);
      const r = mix(radius[i], radius[i + 1], t) * (v < 0.02 ? v / 0.02 : 1);
      return add(c, add(mul(x, Math.cos(u * TAU) * r), mul(y, Math.sin(u * TAU) * r)));
    });
  }
  normals(m);
  return m;
}

// Cape --------------------------------------------------------------------------------------------
function buildCape(time) {
  const m = mesh();
  grid(m, 200, 240, (u, v) => {
    const s = u * 2 - 1;
    const top = [-0.02 + s * 0.275, 1.452 - 0.035 * s * s, -0.092 - 0.045 * (1 - s * s) + 0.2 * s ** 6];
    const spread = 1 + 1.1 * v;
    const phase = time * 7.5;
    const fold = 0.055 * smooth(0.02, 0.4, v) * Math.sin(u * 27 + 2.2 * Math.sin(v * 3.1 + u * 4) - 0.35 * phase * v)
      + 0.018 * v * Math.sin(u * 61 + v * 9);
    const flutter = 0.085 * v * v * Math.sin(v * 7.5 - phase + s * 2.4) + 0.035 * v * Math.sin(v * 13 - phase * 1.6 + s * 5);
    const wind = 0.62 * v ** 1.7 * (0.55 + 0.55 * s);
    return [
      top[0] + s * 0.27 * (spread - 1) + wind,
      top[1] - 0.98 * v + 0.28 * v ** 2.2 + 0.5 * flutter * v + 0.012 * Math.sin(u * 19) * v,
      top[2] - 0.2 * v ** 0.8 + fold + flutter - 0.2 * s ** 6 * smooth(0, 0.35, v),
    ];
  });
  // A rolled hem along the shoulders.
  grid(m, 200, 12, (u, v) => {
    const s = u * 2 - 1, a = v * TAU;
    const c = [-0.02 + s * 0.278, 1.454 - 0.035 * s * s, -0.092 - 0.045 * (1 - s * s) + 0.205 * s ** 6];
    const r = 0.016 + 0.004 * Math.sin(u * 90);
    return add(c, [0, Math.cos(a) * r, Math.sin(a) * r]);
  }, true);
  normals(m);
  return m;
}

// Rock --------------------------------------------------------------------------------------------
function boulder(m, centre, half, cells, rough, key, tone) {
  const faces = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  const first = m.pos.length / 3;
  for (const [i, j, k, side] of faces) {
    grid(m, cells, cells, (u, v) => {
      const q = [0, 0, 0];
      q[i] = u * 2 - 1; q[j] = v * 2 - 1; q[k] = side;
      const l = (Math.abs(q[0]) ** 6 + Math.abs(q[1]) ** 6 + Math.abs(q[2]) ** 6) ** (1 / 6);
      const p = [q[0] / l * half[0], q[1] / l * half[1], q[2] / l * half[2]];
      const d = unit(q);
      const w = add(add(p, centre), [key, key * 2, key * 3]);
      const ridge = 1 - Math.abs(noise(mul(w, 4.3)) * 2 - 1);
      const n = (fbm(mul(w, 2.1), 5) - 0.5) * 1.6 + (ridge * ridge - 0.5) * 0.45 + (fbm(mul(w, 17), 3) - 0.45) * 0.16;
      return add(add(p, centre), mul(d, n * rough));
    }, side < 0);
  }
  for (let v = first; v < m.pos.length / 3; v++) {
    const p = [m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2]];
    const a = fbm(mul(p, 6.0), 4), b = fbm(mul(add(p, [7, 3, 5]), 26), 3), strata = noise([p[1] * 23 + 2 * a, 0.5, 0.5]);
    const g = tone * (0.45 + 0.75 * a + 0.5 * (b - 0.45) + 0.25 * (strata - 0.5));
    const moss = smooth(0.52, 0.68, fbm(mul(add(p, [1, 9, 4]), 3.1), 4));
    // Colour bytes are read as (byte / 255)^2 by both renderers.
    const colour = [g * mix(1.08, 0.8, moss), g * mix(1.0, 0.98, moss), g * mix(0.9, 0.55, moss)];
    for (let c = 0; c < 3; c++) m.col[3 * v + c] = Math.round(clamp(Math.sqrt(Math.max(colour[c], 0)), 0, 1) * 255);
  }
}

function buildRock() {
  const m = mesh();
  boulder(m, [0.15, 0.36, 0.14], [1.0, 0.34, 0.34], 150, 0.11, 1.3, 0.16); // ledge in front
  boulder(m, [-0.6, -0.15, -0.05], [0.9, 0.62, 0.55], 90, 0.2, 4.1, 0.12); // cliff face below
  boulder(m, [1.05, -0.25, 0.0], [0.65, 0.7, 0.5], 90, 0.22, 2.2, 0.11);
  boulder(m, [-0.86, 0.66, 0.02], [0.19, 0.2, 0.2], 60, 0.09, 8.7, 0.15);
  // Far peaks, for the haze.
  boulder(m, [-6.5, -3.4, -13], [3.2, 3.9, 2.2], 70, 0.7, 3.3, 0.1);
  boulder(m, [5.5, -5.2, -19], [5.0, 5.2, 3.0], 70, 0.9, 5.9, 0.1);
  boulder(m, [-1.0, -8.0, -28], [9.0, 7.0, 4.0], 70, 1.3, 6.6, 0.1);
  normals(m);
  return m;
}

// Sword, from the WASM of the project (read only). Source units are decimetres ----------------------
function buildSword() {
  const bytes = readFileSync(join(root, '../sword-realistic/build/sword.wasm'));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (n) => {
    const p = wasm.blood_alloc(n * 4, 16) >>> 0;
    new Uint8Array(wasm.memory.buffer, p, n * 4).fill(0);
    return [p, n];
  };
  const sizes = alloc(4);
  wasm.sword_sizes(...sizes);
  const [stride, maxVerts, maxIndices] = new Uint32Array(wasm.memory.buffer, ...sizes);
  const verts = alloc(maxVerts * stride), indices = alloc(maxIndices), counts = alloc(4);
  wasm.sword_mesh(...verts, ...indices, ...counts);
  const [, , swordIndices, overflow] = new Uint32Array(wasm.memory.buffer, ...counts);
  if (overflow) throw new Error('sword buffers are too small');
  const v = new Float32Array(wasm.memory.buffer, ...verts);
  const idx = new Uint32Array(wasm.memory.buffer, ...indices);
  // material id -> output mesh
  const parts = { steel: mesh(), forged: mesh(), leather: mesh() };
  const which = (id) => (id === 0 ? 'steel' : id === 2 ? 'leather' : 'forged');
  const remap = { steel: new Map(), forged: new Map(), leather: new Map() };
  const yaw = -0.42, lean = -0.1, base = [0.46, 0.615, 0.3];
  const place = (p) => {
    const q = turn(p, yaw);
    return [q[0] * Math.cos(lean) - q[1] * Math.sin(lean), q[0] * Math.sin(lean) + q[1] * Math.cos(lean), q[2]];
  };
  for (let t = 0; t < swordIndices; t += 3) {
    const name = which(v[idx[t] * stride + 13]);
    const m = parts[name];
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k];
      let j = remap[name].get(i);
      if (j === undefined) {
        j = m.pos.length / 3;
        remap[name].set(i, j);
        const o = i * stride;
        m.pos.push(...add(place([v[o] * 0.1, v[o + 1] * 0.1, v[o + 2] * 0.1]), base));
        m.nrm.push(...unit(place([v[o + 3], v[o + 4], v[o + 5]])));
      }
      m.idx.push(j);
    }
  }
  Object.values(parts).forEach(orient);
  return parts;
}

/// Makes the winding of each triangle agree with its vertex normals: Cycles needs that.
function orient(m) {
  const at = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    const face = cross(sub(at(m.pos, b), at(m.pos, a)), sub(at(m.pos, c), at(m.pos, a)));
    if (dot(face, add(add(at(m.nrm, a), at(m.nrm, b)), at(m.nrm, c))) < 0) {
      m.idx[t + 1] = c;
      m.idx[t + 2] = b;
    }
  }
}

// Hair --------------------------------------------------------------------------------------------
const insideHead = (p, grow) => {
  const q = turn(sub(p, HEAD.c), -HEAD.yaw);
  return Math.hypot(q[0] / (HEAD.r[0] * grow), q[1] / (HEAD.r[1] * grow), q[2] / (HEAD.r[2] * grow));
};
function pushOut(p, lift) {
  let q = p;
  const h = insideHead(q, 1.0);
  const limit = 1.03 + lift;
  if (h < limit) q = add(HEAD.c, mul(sub(q, HEAD.c), limit / Math.max(h, 0.2)));
  // Neck and back: an elliptic column that widens into the shoulders.
  const y = q[1];
  if (y < 1.55 && y > 0.6) {
    const t = smooth(1.52, 1.4, y), w = mix(0.066, 0.25, t) + lift * 0.05, d = mix(0.07, 0.15, t) + lift * 0.05;
    const x = (q[0] + 0.02) / w, z = (q[2] + 0.012) / d, r = Math.hypot(x, z);
    if (r < 1) q = [-0.02 + x / r * w, y, -0.012 + z / r * d];
  }
  return q;
}

const scalp = (d) => d[1] > 0.45 - 0.0 * d[2] ? d[2] < 0.62 + 0.5 * (d[1] - 0.6) : (d[2] < 0.12 && d[1] > -0.5) || (d[2] < -0.35 && d[1] > -0.72);

function makeRoots() {
  const roots = [];
  while (roots.length < STRANDS) {
    const z = rand() * 2 - 1, a = rand() * TAU, s = Math.sqrt(1 - z * z);
    const d = [s * Math.cos(a), z, s * Math.sin(a)];
    if (!scalp(d)) continue;
    roots.push({ d, r: [rand(), rand(), rand(), rand()] });
  }
  return roots;
}

const WIND = unit([1, 0.06, -0.35]);

/// One strand: walks from the root; the direction goes from the skin normal to gravity and then wind.
function walk(d, length, phase, time, lift) {
  const root = headPoint(d);
  const normal = unit(turn([d[0] / HEAD.r[0], d[1] / HEAD.r[1], d[2] / HEAD.r[2]], HEAD.yaw));
  const comb = unit(turn([d[0] * 0.55, -0.25, -0.8], HEAD.yaw));
  let dir = unit(add(mul(normal, 0.35), sub(comb, mul(normal, dot(comb, normal)))));
  const pts = [root];
  let p = root;
  const step = length / (POINTS - 1);
  for (let k = 1; k < POINTS; k++) {
    const t = k / (POINTS - 1);
    const gust = 0.8 + 0.45 * Math.sin(time * 5.1 - t * 4 + phase * 0.6) + 0.2 * Math.sin(time * 11 - t * 9 + phase);
    const pull = add([0, -0.62 * (0.25 + t), 0], mul(WIND, 1.15 * t * t * gust));
    const side = cross(WIND, [0, 1, 0]);
    const wave = add(mul([0, 1, 0], 0.5 * t * Math.sin(time * 8.3 - t * 10 + phase * 1.7)), mul(side, 0.4 * t * Math.sin(time * 6.7 - t * 8 + phase)));
    dir = unit(add(dir, mul(add(pull, wave), 0.34)));
    p = pushOut(add(p, mul(dir, step)), lift * Math.min(1, t * 4));
    pts.push(p);
  }
  return pts;
}

function buildHair(roots, clumps, time) {
  const data = new Float32Array(STRANDS * POINTS * 3);
  const guides = clumps.map((c) => walk(c.d, c.length, c.phase, time, c.lift));
  for (let s = 0; s < STRANDS; s++) {
    const { d, r, clump } = roots[s];
    const c = clumps[clump];
    const own = walk(d, c.length * (0.82 + 0.36 * r[0]), c.phase + (r[1] - 0.5) * 1.2, time, c.lift * (0.3 + r[2]));
    const stray = r[3] < 0.06;
    for (let k = 0; k < POINTS; k++) {
      const t = k / (POINTS - 1);
      // Tips gather on the guide of the clump; a few strands stay loose.
      const gather = stray ? 0 : 0.82 * smooth(0.0, 0.85, t);
      const frizz = (stray ? 0.014 : 0.0028) * t;
      const wob = [Math.sin(k * 1.9 + r[0] * 40), Math.sin(k * 2.3 + r[1] * 40), Math.sin(k * 1.7 + r[2] * 40)];
      let p = add(own[k], mul(sub(guides[clump][k], own[k]), gather));
      p = add(p, mul(wob, frizz));
      if (k > 0) p = pushOut(p, 0.004 + 0.01 * r[2]);
      data.set(p, (s * POINTS + k) * 3);
    }
  }
  return data;
}

// Files -------------------------------------------------------------------------------------------
function packMesh(m) {
  const nv = m.pos.length / 3, nt = m.idx.length / 3;
  const colBytes = Math.ceil(nv * 3 / 4) * 4;
  const b = Buffer.alloc(8 + nv * 24 + colBytes + nt * 12);
  b.writeUInt32LE(nv, 0); b.writeUInt32LE(nt, 4);
  let o = 8;
  for (const x of m.pos) { b.writeFloatLE(x, o); o += 4; }
  for (const x of m.nrm) { b.writeFloatLE(x, o); o += 4; }
  for (let i = 0; i < nv * 3; i++) b[o + i] = m.col[i] ?? 0;
  o += colBytes;
  for (const x of m.idx) { b.writeUInt32LE(x, o); o += 4; }
  return b;
}
function packHair(data) {
  const h = Buffer.alloc(8);
  h.writeUInt32LE(STRANDS, 0); h.writeUInt32LE(POINTS, 4);
  return Buffer.concat([h, Buffer.from(data.buffer)]);
}

const sword = buildSword();
const skin = buildSkin();
const rock = buildRock();
const statics = [['skin', skin], ['rock', rock], ['steel', sword.steel], ['forged', sword.forged], ['leather', sword.leather]];
const count = Buffer.alloc(4); count.writeUInt32LE(statics.length, 0);
writeFileSync(join(out, 'static.bin'), Buffer.concat([count, ...statics.map(([, m]) => packMesh(m))]));

const roots = makeRoots();
const clumps = [];
for (let i = 0; i < 420; i++) {
  const d = roots[Math.floor(rand() * STRANDS)].d;
  const back = smooth(0.3, -0.6, d[2]);
  clumps.push({ d, length: 0.2 + 0.17 * rand() + 0.09 * back, phase: rand() * TAU, lift: 0.015 + 0.09 * rand() * rand() });
}
for (const root of roots) {
  let best = 0, at = Infinity;
  for (let c = 0; c < clumps.length; c++) {
    const q = clumps[c].d, e = (q[0] - root.d[0]) ** 2 + (q[1] - root.d[1]) ** 2 + (q[2] - root.d[2]) ** 2;
    if (e < at) { at = e; best = c; }
  }
  root.clump = best;
}

const triangles = Object.fromEntries(statics.map(([n, m]) => [n, m.idx.length / 3]));
for (let f = 0; f < FRAMES; f++) {
  const time = 0.4 + f / FPS;
  const cape = buildCape(time);
  triangles.cape = cape.idx.length / 3;
  const name = `anim_${String(f).padStart(2, '0')}.bin`;
  writeFileSync(join(out, name), Buffer.concat([packMesh(cape), packHair(buildHair(roots, clumps, time))]));
}

// Look: shared by the two renderers. Colours are linear.
const scene = {
  frames: FRAMES,
  fps: FPS,
  strands: STRANDS,
  points: POINTS,
  triangles,
  camera: { eye: [0.22, 1.47, 2.45], target: [0.1, 1.31, 0.0], fovY: 30 },
  sun: { dir: unit([0.8, 0.36, -0.22]), irradiance: [6.0, 4.3, 2.7], radiusDeg: 0.5 },
  sky: { zenith: [0.1, 0.2, 0.48], horizon: [0.78, 0.56, 0.42], ground: [0.16, 0.12, 0.09], curve: 0.5 },
  haze: { colour: [0.55, 0.45, 0.4], density: 0.045 },
  hair: { rootRadius: 0.000065, tipRadius: 0.000012, melanin: 0.62, redness: 0.45, roughness: 0.28, radial: 0.32, tiltDeg: 2.0, ior: 1.55 },
  materials: {
    skin: { base: [0.45, 0.22, 0.14], roughness: 0.46, ior: 1.4, sss: 1.0, sssRadius: [0.0048, 0.0022, 0.0011] },
    rock: { base: [1, 1, 1], roughness: 0.82, ior: 1.5, vertexColour: true },
    cape: { base: [0.11, 0.012, 0.009], roughness: 0.85, ior: 1.45, sheen: [0.22, 0.045, 0.03], sheenRoughness: 0.45 },
    steel: { base: [0.56, 0.565, 0.57], roughness: 0.2, ior: 1.5, metallic: 1.0 },
    forged: { base: [0.32, 0.29, 0.24], roughness: 0.4, ior: 1.5, metallic: 1.0 },
    leather: { base: [0.052, 0.023, 0.011], roughness: 0.52, ior: 1.5 },
  },
};
writeFileSync(join(out, 'scene.json'), JSON.stringify(scene, null, 1));
console.log(JSON.stringify(triangles), `${STRANDS} strands x ${POINTS} points`);
