// The character, painted once with curves and gradients. Coordinates are head radii, facing left, y up;
// the face outline matches the collision outline of the game.
const HEAD = 1.55;

function paintLayer(x0, y0, x1, y1, draw, scale = 260) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((x1 - x0) * scale);
  canvas.height = Math.round((y1 - y0) * scale);
  const g = canvas.getContext('2d');
  g.setTransform(scale, 0, 0, -scale, -x0 * scale, y1 * scale);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  draw(g, scale);
  return { canvas, box: [x0 * HEAD, y0 * HEAD, x1 * HEAD, y1 * HEAD] };
}

// A path written as a start point and cubic segments.
function path(start, curves, close = true) {
  const p = new Path2D();
  p.moveTo(...start);
  for (const c of curves) p.bezierCurveTo(...c);
  if (close) p.closePath();
  return p;
}

// A soft spot of colour, kept inside `clip`.
function glow(g, clip, x, y, rx, ry, color, angle = 0) {
  g.save();
  if (clip) g.clip(clip);
  g.translate(x, y);
  g.rotate(angle);
  g.scale(rx, ry);
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  fill.addColorStop(0, `rgba(${color})`);
  fill.addColorStop(1, `rgba(${color.replace(/[^,]+$/, '0')})`);
  g.fillStyle = fill;
  g.beginPath();
  g.arc(0, 0, 1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function stroke(g, p, width, color, blur = 0, clip = null, scale = 260) {
  g.save();
  if (clip) g.clip(clip);
  if (blur) g.filter = `blur(${blur * scale}px)`;
  g.lineWidth = width;
  g.strokeStyle = color;
  g.stroke(p);
  g.restore();
}

// Forehead, nose, lips, chin, jaw and neck; then up the nape and over the skull.
const HEAD_PATH = () => path([0.02, 1.08], [
  [-0.42, 1.09, -0.8, 0.86, -0.92, 0.5],
  [-0.98, 0.32, -0.98, 0.2, -0.95, 0.09],
  [-0.93, 0.02, -0.9, -0.02, -0.91, -0.08],
  [-0.95, -0.2, -1.04, -0.34, -1.12, -0.43],
  [-1.17, -0.5, -1.12, -0.555, -1.04, -0.56],
  [-0.99, -0.565, -0.96, -0.58, -0.955, -0.62],
  [-0.95, -0.66, -0.985, -0.69, -0.995, -0.725],
  [-1.005, -0.765, -0.95, -0.775, -0.935, -0.79],
  [-0.95, -0.805, -0.985, -0.815, -0.975, -0.86],
  [-0.965, -0.91, -0.89, -0.92, -0.885, -0.975],
  [-0.885, -1.02, -0.945, -1.05, -0.935, -1.14],
  [-0.925, -1.24, -0.84, -1.3, -0.72, -1.29],
  [-0.56, -1.27, -0.42, -1.25, -0.31, -1.36],
  [-0.2, -1.43, -0.19, -1.6, -0.2, -1.78],
  [-0.21, -1.92, -0.3, -2.02, -0.44, -2.14],
  [-0.2, -2.3, 0.45, -2.3, 0.82, -2.05],
  [0.66, -1.86, 0.53, -1.6, 0.52, -1.25],
  [0.52, -1.02, 0.58, -0.86, 0.72, -0.68],
  [0.92, -0.42, 1.05, -0.1, 1.04, 0.22],
  [1.03, 0.74, 0.6, 1.08, 0.02, 1.08],
]);

function paintFace(g, scale, closed) {
  const head = HEAD_PATH();
  const skin = g.createLinearGradient(-1.1, 0.9, 0.9, -1.9);
  skin.addColorStop(0, '#ffd9c0');
  skin.addColorStop(0.45, '#f8c5a4');
  skin.addColorStop(1, '#e0a084');
  g.fillStyle = skin;
  g.fill(head);
  // Volume: forehead light, shade under the jaw, along the neck and at the temple.
  glow(g, head, -0.66, 0.5, 0.42, 0.5, '255,236,220,0.75');
  glow(g, head, -0.62, -0.95, 0.4, 0.3, '255,226,206,0.45');
  const under = path([-0.82, -1.25], [[-0.55, -1.23, -0.24, -1.17, -0.02, -1.0], [0.1, -0.9, 0.15, -0.76, 0.17, -0.62], [0.32, -0.9, 0.4, -1.3, 0.34, -1.75], [0.1, -1.9, -0.2, -1.8, -0.3, -1.62], [-0.3, -1.4, -0.5, -1.33, -0.82, -1.25]]);
  g.save();
  g.clip(head);
  g.filter = `blur(${0.045 * scale}px)`;
  const shade = g.createLinearGradient(-0.2, -1.05, -0.1, -1.75);
  shade.addColorStop(0, 'rgba(160,76,62,0.62)');
  shade.addColorStop(1, 'rgba(160,76,62,0.1)');
  g.fillStyle = shade;
  g.fill(under);
  g.restore();
  stroke(g, path([-0.76, -1.245], [[-0.52, -1.22, -0.22, -1.16, -0.02, -0.995], [0.09, -0.9, 0.14, -0.78, 0.16, -0.64]], false), 0.016, 'rgba(150,72,58,0.28)', 0.014, head, scale);
  glow(g, head, -0.4, -1.04, 0.4, 0.16, '255,224,204,0.55', 0.3);
  glow(g, head, -0.05, -1.62, 0.42, 0.34, '168,86,70,0.5');
  glow(g, head, 0.4, -1.5, 0.3, 0.75, '176,96,78,0.32');
  glow(g, head, 0.62, 0.3, 0.6, 0.9, '190,110,86,0.28');
  stroke(g, path([0.1, -1.15], [[-0.02, -1.45, -0.1, -1.7, -0.24, -2.04]], false), 0.07, 'rgba(184,104,86,0.28)', 0.035, head, scale);
  // Blush and the warm tip of the nose.
  glow(g, head, -0.54, -0.46, 0.34, 0.25, '243,112,112,0.42');
  glow(g, head, -1.05, -0.47, 0.11, 0.09, '236,120,108,0.18');
  // Nose wing and nostril.
  glow(g, head, -0.9, -0.45, 0.085, 0.075, '255,220,200,0.6');
  stroke(g, path([-0.875, -0.46], [[-0.858, -0.5, -0.875, -0.535, -0.915, -0.542]], false), 0.022, 'rgba(172,88,72,0.5)', 0.008, null, scale);
  g.fillStyle = 'rgba(122,54,50,0.85)';
  g.beginPath();
  g.ellipse(-0.99, -0.541, 0.04, 0.014, 0.22, 0, Math.PI * 2);
  g.fill();
  // Lips, soft and inside the line of the profile.
  const upper = path([-0.958, -0.63], [[-0.95, -0.675, -0.985, -0.69, -0.995, -0.725], [-1.005, -0.765, -0.95, -0.775, -0.93, -0.792], [-0.89, -0.795, -0.84, -0.785, -0.78, -0.79], [-0.83, -0.74, -0.86, -0.722, -0.89, -0.725], [-0.93, -0.7, -0.94, -0.66, -0.958, -0.63]]);
  const lower = path([-0.93, -0.796], [[-0.95, -0.805, -0.985, -0.815, -0.975, -0.86], [-0.965, -0.91, -0.91, -0.915, -0.89, -0.945], [-0.84, -0.9, -0.8, -0.83, -0.78, -0.792], [-0.84, -0.8, -0.88, -0.797, -0.93, -0.796]]);
  g.fillStyle = '#c4545f';
  g.fill(upper);
  g.fillStyle = '#df7178';
  g.fill(lower);
  glow(g, lower, -0.93, -0.84, 0.07, 0.035, '255,214,210,0.95');
  stroke(g, path([-0.93, -0.794], [[-0.87, -0.806, -0.82, -0.784, -0.765, -0.787]], false), 0.013, '#8c3440');
  glow(g, head, -0.83, -0.95, 0.14, 0.06, '184,98,82,0.35');
  // Eye in profile, set back from the nose, at half the height of the head.
  glow(g, head, -0.64, -0.08, 0.2, 0.15, '184,104,92,0.3');
  const white = path([-0.755, -0.062], [[-0.69, -0.05, -0.6, -0.08, -0.525, -0.132], [-0.6, -0.168, -0.67, -0.188, -0.745, -0.182], [-0.772, -0.145, -0.776, -0.1, -0.755, -0.062]]);
  if (!closed) {
    g.fillStyle = '#fbf2ee';
    g.fill(white);
    g.save();
    g.clip(white);
    const iris = g.createLinearGradient(-0.76, -0.07, -0.73, -0.17);
    iris.addColorStop(0, '#1d4a3e');
    iris.addColorStop(1, '#6fbf9a');
    g.fillStyle = iris;
    g.beginPath();
    g.ellipse(-0.742, -0.12, 0.028, 0.058, -0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#120b10';
    g.beginPath();
    g.ellipse(-0.754, -0.118, 0.012, 0.03, -0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(-0.748, -0.095, 0.01, 0, Math.PI * 2);
    g.fill();
    glow(g, null, -0.66, -0.06, 0.18, 0.045, '110,60,62,0.5');
    g.restore();
  } else {
    g.fillStyle = '#eeb69c';
    g.fill(white);
  }
  const lid = closed
    ? path([-0.772, -0.165], [[-0.71, -0.19, -0.6, -0.175, -0.515, -0.132]], false)
    : path([-0.768, -0.064], [[-0.69, -0.038, -0.6, -0.072, -0.508, -0.134]], false);
  stroke(g, lid, 0.032, '#3a1d1c');
  // Lashes point to the front.
  const lashes = closed
    ? [[-0.772, -0.165, -0.845, -0.2], [-0.735, -0.178, -0.79, -0.232], [-0.69, -0.182, -0.72, -0.238]]
    : [[-0.766, -0.064, -0.862, -0.05], [-0.75, -0.054, -0.832, -0.008], [-0.716, -0.052, -0.775, 0.012]];
  for (const [ax, ay, bx, by] of lashes) stroke(g, path([ax, ay], [[ax + (bx - ax) * 0.45, ay + (by - ay) * 0.15, bx + 0.015, by - 0.015, bx, by]], false), 0.015, '#3a1d1c');
  if (!closed) stroke(g, path([-0.748, -0.186], [[-0.67, -0.195, -0.6, -0.175, -0.525, -0.137]], false), 0.01, 'rgba(120,58,52,0.5)');
  stroke(g, path([-0.74, 0.004], [[-0.66, 0.03, -0.58, 0.0, -0.49, -0.085]], false), 0.012, 'rgba(170,92,80,0.55)');
  // Brow, a tapered arc.
  const brow = path([-0.865, 0.085], [[-0.75, 0.18, -0.57, 0.19, -0.37, 0.08], [-0.55, 0.135, -0.72, 0.13, -0.855, 0.042]]);
  g.fillStyle = 'rgba(88,48,34,0.92)';
  g.fill(brow);
  paintEar(g);
}

// Between the brow and the base of the nose.
function paintEar(g) {
  const ear = path([0.04, -0.08], [[0.1, 0.09, 0.37, 0.09, 0.39, -0.12], [0.41, -0.28, 0.3, -0.34, 0.27, -0.45], [0.24, -0.57, 0.12, -0.61, 0.07, -0.52], [0.03, -0.45, 0.07, -0.4, 0.03, -0.32], [-0.01, -0.24, 0.0, -0.16, 0.04, -0.08]]);
  g.save();
  g.filter = 'blur(6px)';
  g.translate(0.025, -0.02);
  g.fillStyle = 'rgba(150,76,60,0.45)';
  g.fill(ear);
  g.restore();
  const fill = g.createLinearGradient(0.0, 0.0, 0.4, -0.55);
  fill.addColorStop(0, '#ffd0b4');
  fill.addColorStop(1, '#e59c84');
  g.fillStyle = fill;
  g.fill(ear);
  glow(g, ear, 0.19, -0.24, 0.13, 0.2, '196,96,80,0.6');
  stroke(g, path([0.09, -0.08], [[0.15, 0.03, 0.33, 0.02, 0.33, -0.14], [0.33, -0.27, 0.23, -0.31, 0.22, -0.42]], false), 0.022, 'rgba(178,88,72,0.75)');
  stroke(g, path([0.1, -0.36], [[0.18, -0.34, 0.2, -0.25, 0.16, -0.18], [0.14, -0.14, 0.12, -0.12, 0.11, -0.11]], false), 0.02, 'rgba(178,88,72,0.6)');
  stroke(g, path([0.06, -0.26], [[0.11, -0.27, 0.11, -0.36, 0.06, -0.37]], false), 0.024, 'rgba(160,76,64,0.8)');
  stroke(g, ear, 0.014, 'rgba(178,96,78,0.55)');
  const gold = g.createRadialGradient(0.12, -0.575, 0.005, 0.135, -0.6, 0.055);
  gold.addColorStop(0, '#fff3c4');
  gold.addColorStop(0.5, '#f2c14e');
  gold.addColorStop(1, '#a8741c');
  stroke(g, path([0.135, -0.525], [[0.13, -0.545, 0.135, -0.555, 0.135, -0.565]], false), 0.012, '#c99a35');
  g.fillStyle = gold;
  g.beginPath();
  g.arc(0.135, -0.605, 0.045, 0, Math.PI * 2);
  g.fill();
}

// Shade of the roots, so that no skin shows between hairs.
function paintCap(g, scale, color) {
  const cap = path([-0.66, 0.86], [[-0.45, 1.02, -0.25, 1.07, 0.05, 1.05], [0.66, 1.03, 1.02, 0.7, 1.02, 0.2], [1.02, -0.18, 0.92, -0.45, 0.72, -0.72], [0.58, -0.86, 0.48, -0.72, 0.5, -0.45], [0.56, -0.15, 0.4, 0.08, 0.16, 0.16], [-0.04, 0.22, -0.2, 0.34, -0.34, 0.52], [-0.45, 0.66, -0.56, 0.78, -0.66, 0.86]]);
  g.save();
  g.filter = `blur(${0.05 * scale}px)`;
  g.globalAlpha = 0.72;
  g.translate(0.1, 0.4);
  g.scale(0.94, 0.94);
  g.translate(-0.1, -0.4);
  g.fillStyle = color;
  g.fill(cap);
  g.restore();
}

function paintBody(g, scale) {
  // Chest and back in skin, then the dress over them.
  const chest = path([-0.3, -2.02], [[-0.42, -2.14, -0.62, -2.3, -0.72, -2.55], [-0.5, -2.7, 0.5, -2.7, 1.1, -2.45], [1.0, -2.2, 0.8, -2.08, 0.6, -1.86], [0.45, -2.2, 0.0, -2.28, -0.3, -2.02]]);
  const skin = g.createLinearGradient(-0.6, -1.9, 1.0, -2.8);
  skin.addColorStop(0, '#f8c5a4');
  skin.addColorStop(1, '#dd9c80');
  g.fillStyle = skin;
  g.fill(chest);
  glow(g, chest, 0.1, -2.02, 0.5, 0.2, '170,88,70,0.45');
  stroke(g, path([-0.34, -2.2], [[-0.14, -2.3, 0.06, -2.3, 0.22, -2.22]], false), 0.022, 'rgba(176,96,78,0.45)', 0.008, null, scale);
  const dress = path([-0.66, -2.42], [[-0.78, -2.66, -0.83, -2.95, -0.76, -3.22], [-0.7, -3.45, -0.56, -3.55, -0.56, -3.8], [-0.58, -4.2, -0.72, -4.7, -0.8, -5.2], [-0.1, -5.2, 0.9, -5.2, 1.55, -5.2], [1.42, -4.4, 1.34, -3.6, 1.38, -3.0], [1.4, -2.65, 1.3, -2.4, 1.06, -2.24], [0.7, -2.55, -0.1, -2.75, -0.66, -2.42]]);
  const cloth = g.createLinearGradient(-0.9, -2.4, 1.4, -4.6);
  cloth.addColorStop(0, '#48b6b4');
  cloth.addColorStop(0.5, '#2b8d93');
  cloth.addColorStop(1, '#1c6470');
  g.fillStyle = cloth;
  g.fill(dress);
  glow(g, dress, -0.45, -2.85, 0.45, 0.7, '150,226,214,0.3');
  stroke(g, path([-0.74, -3.3], [[-0.55, -3.5, -0.35, -3.52, -0.15, -3.46]], false), 0.1, 'rgba(10,54,66,0.22)', 0.07, dress, scale);
  for (const [a, b] of [[-0.35, -0.5], [0.05, 0.02], [0.95, 1.12]]) stroke(g, path([a, -3.8], [[a - 0.05, -4.2, b, -4.6, b - 0.04, -5.2]], false), 0.09, 'rgba(12,62,74,0.28)', 0.04, dress, scale);
  stroke(g, path([-0.66, -2.42], [[-0.1, -2.75, 0.7, -2.55, 1.06, -2.24]], false), 0.055, '#f4d58a');
  // The near arm, with a short puffed sleeve over the shoulder.
  const arm = path([0.02, -2.95], [[-0.06, -3.5, -0.02, -4.1, 0.04, -4.45], [0.08, -4.75, 0.06, -5.0, 0.04, -5.2], [0.3, -5.2, 0.5, -5.2, 0.62, -5.2], [0.66, -4.8, 0.74, -4.4, 0.76, -4.0], [0.8, -3.55, 0.86, -3.15, 0.78, -2.85], [0.55, -2.7, 0.25, -2.75, 0.02, -2.95]]);
  g.save();
  g.filter = `blur(${0.06 * scale}px)`;
  g.translate(0.09, -0.05);
  g.fillStyle = 'rgba(8,44,56,0.5)';
  g.fill(arm);
  g.restore();
  const flesh = g.createLinearGradient(-0.05, -3.6, 0.8, -3.7);
  flesh.addColorStop(0, '#ffd3b8');
  flesh.addColorStop(0.55, '#f5bd9c');
  flesh.addColorStop(1, '#d9937a');
  g.fillStyle = flesh;
  g.fill(arm);
  const sleeve = path([-0.04, -3.06], [[-0.12, -2.5, 0.12, -2.2, 0.46, -2.2], [0.8, -2.22, 1.02, -2.58, 0.9, -3.02], [0.86, -3.12, 0.8, -3.14, 0.72, -3.1], [0.5, -3.02, 0.22, -3.02, 0.06, -3.12], [0.01, -3.14, -0.03, -3.12, -0.04, -3.06]]);
  const puff = g.createRadialGradient(0.28, -2.45, 0.05, 0.42, -2.7, 0.7);
  puff.addColorStop(0, '#6fd0c8');
  puff.addColorStop(0.6, '#2f969a');
  puff.addColorStop(1, '#1d6a75');
  g.fillStyle = puff;
  g.fill(sleeve);
  stroke(g, path([0.0, -3.08], [[0.22, -2.99, 0.55, -3.0, 0.88, -3.05]], false), 0.05, '#f4d58a');
  glow(g, arm, 0.4, -3.2, 0.5, 0.18, '150,70,58,0.45');
}

const DYES = ['#6b3a22', '#1f1a22', '#c8933a', '#a12f28', '#6d349a', '#1a7d86'];

// eslint-disable-next-line no-unused-vars
function paintCharacter() {
  const face = (closed) => paintLayer(-1.3, -2.45, 1.2, 1.25, (g, s) => paintFace(g, s, closed));
  const layers = { open: face(false), closed: face(true), body: paintLayer(-1.2, -5.25, 1.75, -1.65, paintBody) };
  DYES.forEach((color, i) => { layers[`cap${i}`] = paintLayer(-0.95, -1.05, 1.25, 1.3, (g, s) => paintCap(g, s, color), 120); });
  return layers;
}
