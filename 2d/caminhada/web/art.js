// The walkers, painted part by part into one atlas. Each part lies along +x from its pivot A to its end B,
// at 300 pixels for a metre; its front (or back of an animal) is up.
const PPM = 300;

function makeAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 2048;
  const g = canvas.getContext('2d');
  let seed = 7;
  const rnd = (a = 0, b = 1) => { seed = (seed * 48271) % 2147483647; return a + (b - a) * (seed / 2147483647); };
  const parts = [];
  let cx = 4, cy = 4, row = 0;

  // len: pixels from A to B; back, front: room before A and after B; half: room on each side of the axis.
  function part(len, back, front, half, flip, draw) {
    const w = Math.ceil(len + back + front), h = Math.ceil(half * 2);
    if (cx + w + 4 > canvas.width) { cx = 4; cy += row + 6; row = 0; }
    g.save();
    g.translate(cx + back, cy + half);
    if (flip) g.scale(1, -1);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    draw(len);
    g.restore();
    parts.push({ rect: [cx, cy, w, h], ends: [back, half, back + len, half] });
    cx += w + 6;
    row = Math.max(row, h);
  }

  const shape = (points) => {
    const p = new Path2D();
    p.moveTo(points[0], points[1]);
    for (let i = 2; i + 5 < points.length; i += 6) p.bezierCurveTo(...points.slice(i, i + 6));
    p.closePath();
    return p;
  };
  const fill = (path, top, bottom, y0, y1, outline = 'rgba(24,14,16,0.85)') => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, top);
    gr.addColorStop(1, bottom);
    g.fillStyle = gr;
    g.fill(path);
    if (outline) { g.lineWidth = 2.4; g.strokeStyle = outline; g.stroke(path); }
  };
  const stroke = (points, width, color) => {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i + 5 < points.length; i += 6) g.bezierCurveTo(...points.slice(i, i + 6));
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  };
  const disc = (x, y, rx, ry, color, angle = 0) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    g.fill();
  };
  // Short strokes of fur inside a path, flowing toward `dir`.
  const fur = (path, box, count, dir, len, colors, width = 1.3, spread = 0.35) => {
    g.save();
    g.clip(path);
    for (let i = 0; i < count; i++) {
      const x = rnd(box[0], box[2]), y = rnd(box[1], box[3]);
      const a = dir + rnd(-spread, spread), l = len * rnd(0.6, 1.3);
      g.strokeStyle = colors[Math.floor(rnd(0, colors.length - 0.01))];
      g.lineWidth = width * rnd(0.7, 1.3);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 - 1.5, x + Math.cos(a + 0.2) * l, y + Math.sin(a + 0.2) * l);
      g.stroke();
    }
    g.restore();
  };
  // Hairs standing out of a silhouette.
  const bristle = (points, count, len, color, width = 1.1, lean = 0.5) => {
    for (let i = 0; i < count; i++) {
      const k = Math.floor(rnd(0, points.length / 2 - 1.001)) * 2;
      const t = rnd();
      const x = points[k] + (points[k + 2] - points[k]) * t, y = points[k + 1] + (points[k + 3] - points[k + 1]) * t;
      const nx = points[k + 3] - points[k + 1], ny = -(points[k + 2] - points[k]);
      const d = Math.hypot(nx, ny) || 1;
      const l = len * rnd(0.4, 1.2);
      g.strokeStyle = color;
      g.lineWidth = width * rnd(0.6, 1.2);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (nx / d) * l * 0.7, y + (ny / d) * l * 0.7, x + (nx / d) * l + lean * l, y + (ny / d) * l);
      g.stroke();
    }
  };

  // 0 torso: pelvis to neck, front up.
  part(138, 34, 26, 62, true, (L) => {
    const pack = shape([28, 22, 30, 52, 72, 62, 104, 50, 122, 40, 122, 18, 100, 14, 74, 12, 46, 12, 28, 22]);
    fill(pack, '#7a5334', '#4e311f', 10, 62);
    stroke([42, 20, 46, 40, 60, 52, 92, 48], 4, '#3b2416');
    const coat = shape([-24, -26, 8, -38, 46, -30, 74, -34, 104, -44, 134, -34, L + 8, -14, L + 14, 4, L + 4, 20, L - 14, 28, 92, 30, 52, 24, 20, 28, -6, 30, -26, 26, -30, 12, -34, -8, -30, -20, -24, -26]);
    fill(coat, '#5d8a7a', '#2f4f4b', -40, 30);
    fur(coat, [-30, -44, L + 14, 30], 240, 0.1, 7, ['rgba(255,240,210,0.07)', 'rgba(0,0,0,0.09)'], 1, 1.5);
    stroke([8, -30, 40, -18, 90, -22, L - 4, -20], 3, 'rgba(214,190,130,0.85)');
    const belt = shape([10, -33, 18, -12, 18, 10, 12, 29, 17, 30, 25, 30, 30, 28, 36, 8, 34, -12, 27, -31, 21, -33, 15, -34, 10, -33]);
    fill(belt, '#8a5b34', '#4a2c18', -34, 30);
    disc(20, -24, 6, 7, '#d9a441');
    disc(20, -24, 2.6, 3, '#6b4a20');
    const pouch = shape([-2, -30, -22, -28, -24, -6, -8, -4, 4, -4, 6, -14, -2, -30]);
    fill(pouch, '#9a6a3e', '#5a3a22', -30, -4);
    stroke([32, -28, 60, -10, 90, 10, 112, 26], 8, '#6e452a');
    stroke([32, -28, 60, -10, 90, 10, 112, 26], 2, 'rgba(255,215,160,0.45)');
    const scarf = shape([L - 16, -38, L + 4, -34, L + 20, -10, L + 16, 16, L + 8, 26, L - 10, 30, L - 14, 16, L - 4, 2, L - 8, -18, L - 16, -38]);
    fill(scarf, '#d8603c', '#8e2f28', -38, 30);
  });

  // 1 head: neck to crown, the face up (front).
  part(102, 22, 30, 72, true, (L) => {
    const neck = shape([-14, -14, 6, -16, 24, -14, 34, -16, 34, 4, 34, 18, 22, 20, 2, 20, -12, 18, -14, 6, -14, -14]);
    fill(neck, '#e9ad84', '#bd7a5c', -16, 20);
    const hood = shape([8, 16, 4, 48, 32, 68, 68, 62, 104, 56, 126, 24, 118, -10, 112, -30, 96, -40, 80, -34, 66, -2, 40, 4, 8, 16]);
    fill(hood, '#8f2b39', '#5a1824', -30, 66);
    const face = shape([24, -12, 22, -28, 27, -39, 36, -40, 42, -41, 45, -38, 50, -39, 54, -40, 56, -46, 61, -46, 66, -45, 70, -40, 74, -37, 82, -33, 96, -34, 104, -22, 110, -10, 102, 8, 84, 12, 60, 18, 34, 14, 26, 4, 24, 0, 24, -6, 24, -12]);
    fill(face, '#f6c6a0', '#d6916c', -52, 18);
    disc(50, -24, 11, 8, 'rgba(226,100,96,0.3)');
    disc(70, -27, 5.6, 4.2, '#fbf4ee', 0.1);
    disc(70, -29, 2.8, 3.4, '#3d6b58');
    disc(70, -30, 1.4, 1.8, '#140c10');
    stroke([76, -35, 79, -30, 79, -24, 74, -19], 3, '#3a1f18');
    stroke([82, -36, 86, -28, 86, -20, 82, -11], 4.2, '#5a3220');
    stroke([43, -35, 42, -31, 42, -27, 44, -24], 2.4, '#a9525a');
    stroke([52, -38, 55, -36, 57, -36, 59, -39], 1.6, 'rgba(150,80,60,0.6)');
    const hair = shape([88, -34, 104, -36, 118, -18, 112, 6, 106, 26, 80, 30, 66, 14, 74, 8, 90, 6, 98, -6, 104, -18, 98, -28, 88, -34]);
    fill(hair, '#7a4526', '#4a2616', -36, 30);
    fur(hair, [66, -36, 118, 30], 120, 2.4, 14, ['#8e5630', '#54301c', '#a3683a'], 1.4, 0.5);
    disc(60, 2, 6.5, 9, '#e2a37e', 0.3);
    stroke([57, -2, 63, -1, 65, 6, 60, 9], 1.8, '#b9735a');
    const rim = shape([92, -40, 110, -32, 124, -6, 118, 18, 122, 4, 108, -22, 94, -28, 86, -32, 86, -38, 92, -40]);
    fill(rim, '#b23a48', '#6e1c2a', -40, 18);
    stroke([8, 18, 30, 30, 66, 34, 96, 18], 3, 'rgba(232,190,110,0.8)');
  });

  // 2 thigh, 3 shin, 4 boot.
  part(132, 26, 20, 34, false, (L) => {
    const p = shape([-18, -10, -12, -30, 40, -30, 76, -22, 104, -18, L, -20, L + 12, -8, L + 18, 4, L + 8, 18, L - 4, 17, 90, 18, 40, 26, 6, 26, -20, 22, -22, 4, -18, -10]);
    fill(p, '#57506e', '#2e2942', -30, 26);
    stroke([14, -20, 50, -14, 80, -12, 116, -6], 2, 'rgba(255,235,200,0.18)');
    stroke([96, -18, 104, -4, 104, 6, 98, 16], 2, 'rgba(0,0,0,0.3)');
  });
  part(129, 22, 22, 34, false, (L) => {
    const leg = shape([-10, -16, 6, -22, 36, -18, 62, -16, 82, -14, L, -12, L + 6, -8, L + 12, 2, L + 4, 12, L - 6, 12, 80, 14, 50, 24, 24, 22, -2, 22, -16, 12, -14, 0, -13, -8, -10, -16]);
    fill(leg, '#4d4664', '#292539', -22, 24);
    const boot = shape([50, -18, 74, -20, 100, -16, L + 6, -15, L + 14, -10, L + 14, 12, L + 4, 16, 96, 16, 70, 22, 52, 20, 58, 6, 58, -6, 50, -18]);
    fill(boot, '#8c5c38', '#4c2e1c', -20, 22);
    stroke([52, -18, 60, -6, 60, 6, 52, 20], 7, '#a87446');
    stroke([78, -16, 84, -4, 84, 6, 80, 18], 4, '#3d2416');
    disc(81, -10, 3, 3, '#d9a441');
  });
  part(69, 16, 14, 30, false, (L) => {
    const p = shape([-12, -10, -6, -22, 14, -22, 26, -16, 40, -6, L - 6, -8, L + 6, 0, L + 14, 8, L + 6, 16, L - 6, 16, 40, 17, 14, 17, -6, 16, -16, 14, -16, 2, -12, -10]);
    fill(p, '#8c5c38', '#432817', -22, 17);
    const sole = shape([-15, 10, 10, 13, 50, 13, L + 10, 10, L + 8, 20, L - 6, 20, 40, 20, 8, 20, -10, 20, -15, 18, -15, 14, -15, 10]);
    fill(sole, '#3a251a', '#21130d', 10, 20);
    stroke([14, -16, 24, -10, 34, -6, 48, -5], 2.4, 'rgba(255,215,160,0.45)');
  });

  // 5 upper arm, 6 forearm with the hand.
  part(81, 20, 18, 26, false, (L) => {
    const p = shape([-12, -8, -8, -22, 26, -20, 50, -14, L, -13, L + 12, -8, L + 12, 4, L + 6, 13, L - 6, 12, 40, 16, 10, 22, -8, 18, -18, 12, -14, 2, -12, -8]);
    fill(p, '#66967f', '#34574f', -22, 22);
    stroke([L - 16, -13, L - 12, -2, L - 12, 4, L - 16, 13], 5, '#d6be82');
  });
  part(84, 16, 30, 24, false, (L) => {
    const sleeve = shape([-8, -13, 8, -16, 40, -12, 58, -10, 66, -9, 64, 8, 56, 10, 30, 14, 4, 16, -8, 12, -12, 2, -12, -6, -8, -13]);
    fill(sleeve, '#5c8875', '#31504a', -16, 16);
    const cuff = shape([50, -12, 62, -12, 66, -8, 66, 0, 66, 8, 60, 12, 48, 12, 54, 2, 54, -4, 50, -12]);
    fill(cuff, '#8c5c38', '#543420', -12, 12);
    const hand = shape([64, -8, 74, -11, 86, -10, 96, -6, 106, -2, 108, 6, 100, 8, 96, 6, 92, 5, 90, 9, 86, 14, 74, 12, 66, 8, 62, 2, 62, -4, 64, -8]);
    fill(hand, '#f2bd96', '#cc8663', -11, 14);
    stroke([74, -9, 80, -2, 86, 2, 94, 2], 1.6, 'rgba(150,80,60,0.7)');
  });

  // 7 wolf trunk: hips to shoulders, back up.
  part(264, 70, 74, 96, false, (L) => {
    const body = shape([-52, -10, -52, -54, -4, -66, 56, -48, 120, -34, 170, -66, 236, -68, 296, -66, 326, -30, 318, 6, 308, 46, 262, 62, 214, 46, 160, 26, 108, 32, 62, 46, 6, 68, -46, 38, -52, -10]);
    fill(body, '#8b8794', '#4e4a58', -68, 66);
    const belly = shape([-20, 36, 40, 26, 120, 10, 180, 14, 240, 22, 300, 6, 318, 8, 300, 52, 256, 70, 214, 48, 150, 22, 80, 38, 20, 60, -30, 52, -36, 44, -30, 38, -20, 36]);
    g.save();
    g.clip(body);
    g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(226,218,208,0.75)';
    g.fill(belly);
    g.filter = 'blur(14px)';
    disc(130, -52, 170, 22, 'rgba(32,28,40,0.6)');
    g.restore();
    fur(body, [-56, -70, 328, 72], 2200, 2.9, 16, ['rgba(235,232,240,0.35)', 'rgba(38,32,44,0.45)', 'rgba(150,140,150,0.5)'], 1.2, 0.35);
    bristle([-50, -14, -40, -48, 0, -60, 60, -46, 120, -38, 170, -62, 236, -66, 290, -62, 322, -34], 320, 13, '#5b5666', 1.4, -0.9);
    bristle([318, 10, 298, 48, 262, 62, 220, 50], 120, 14, '#b9b2b4', 1.2, -0.6);
  });

  // 8 wolf head: neck to nose.
  part(150, 60, 24, 92, false, (L) => {
    const farEar = shape([30, -38, 36, -66, 42, -82, 50, -88, 58, -70, 64, -56, 64, -40, 52, -34, 40, -32, 32, -34, 30, -38]);
    fill(farEar, '#55505f', '#3a3543', -88, -34);
    const head = shape([-48, -26, -20, -54, 30, -58, 62, -46, 84, -34, 98, -22, 120, -18, 140, -15, 160, -14, 162, -2, 164, 10, 152, 18, 136, 20, 110, 22, 92, 30, 70, 40, 40, 54, 6, 56, -30, 46, -52, 30, -56, 2, -48, -26]);
    fill(head, '#908c9a', '#565160', -56, 54);
    g.save();
    g.clip(head);
    g.filter = 'blur(7px)';
    g.fillStyle = 'rgba(232,224,214,0.85)';
    g.fill(shape([40, 8, 70, 0, 110, 2, 160, 4, 166, 18, 120, 30, 70, 50, 40, 58, 20, 40, 26, 16, 40, 8]));
    g.restore();
    fur(head, [-58, -60, 166, 58], 900, 2.8, 11, ['rgba(240,236,244,0.35)', 'rgba(36,30,42,0.45)'], 1.1, 0.4);
    const jaw = shape([96, 14, 112, 12, 134, 12, 154, 10, 152, 22, 134, 30, 112, 32, 96, 34, 88, 30, 90, 18, 96, 14]);
    fill(jaw, '#cfc6c0', '#8e8690', 10, 34);
    stroke([92, 16, 112, 14, 134, 14, 156, 8], 3.2, '#2a1820');
    g.fillStyle = '#f7f2e6';
    for (const x of [126, 140]) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 3, 22); g.lineTo(x + 7, 12); g.fill(); }
    disc(160, -7, 10, 9, '#1d141c');
    disc(157, -11, 3, 2.4, 'rgba(255,255,255,0.55)');
    stroke([54, -28, 66, -36, 80, -30, 88, -22], 4.5, '#2b2530');
    disc(74, -20, 9, 6.2, '#e8a52a', 0.35);
    disc(76, -20, 2.6, 5, '#160c10', 0.2);
    disc(72, -23, 1.8, 1.6, '#fff');
    const ear = shape([4, -46, 8, -76, 16, -92, 26, -96, 38, -78, 46, -64, 46, -48, 34, -42, 22, -38, 8, -40, 4, -46]);
    fill(ear, '#837e8e', '#4b4655', -96, -40);
    fill(shape([14, -50, 17, -68, 22, -80, 26, -82, 32, -70, 37, -62, 36, -52, 28, -48, 22, -46, 16, -46, 14, -50]), '#c98e88', '#7c5058', -82, -46, null);
    bristle([-46, -28, -20, -52, 4, -56], 70, 14, '#6a6575', 1.3, -0.9);
    bristle([30, 56, 0, 58, -30, 48], 70, 16, '#b4adb2', 1.2, -0.8);
  });

  // 9 wolf upper leg, 10 lower leg, 11 paw.
  part(102, 40, 24, 48, false, (L) => {
    const p = shape([-30, -18, -8, -44, 40, -40, 68, -24, 88, -16, L + 4, -14, L + 14, -2, L + 14, 12, L, 18, L - 10, 14, 68, 14, 40, 34, 4, 42, -28, 38, -40, 10, -30, -18]);
    fill(p, '#868290', '#4c4756', -44, 42);
    fur(p, [-42, -46, L + 16, 44], 500, 0.15, 14, ['rgba(236,232,240,0.3)', 'rgba(36,30,42,0.42)'], 1.2, 0.3);
    bristle([-20, 38, 10, 42, 40, 34, 68, 16], 70, 11, '#6b6674', 1.2, 0.8);
  });
  part(96, 16, 16, 24, false, (L) => {
    const p = shape([-10, -12, 6, -18, 34, -11, 60, -9, 78, -8, L, -10, L + 8, -4, L + 12, 4, L + 6, 10, L - 4, 10, 66, 9, 34, 12, 10, 18, -8, 14, -16, 4, -10, -12]);
    fill(p, '#7b7685', '#45404f', -18, 18);
    fur(p, [-16, -20, L + 12, 20], 220, 0.05, 10, ['rgba(236,232,240,0.3)', 'rgba(36,30,42,0.45)'], 1.1, 0.25);
  });
  part(48, 14, 18, 24, false, (L) => {
    const p = shape([-8, -9, 6, -13, 22, -8, 34, -7, 48, -8, L + 10, -2, L + 14, 6, L + 16, 14, L + 4, 17, L - 10, 16, 24, 15, 10, 16, -4, 12, -12, 6, -12, -4, -8, -9]);
    fill(p, '#aaa4ae', '#5f5968', -13, 17);
    for (const x of [L - 8, L + 1, L + 9]) stroke([x, 8, x + 3, 10, x + 4, 12, x + 4, 16], 1.6, '#35303c');
    for (const x of [L - 4, L + 5, L + 13]) disc(x, 16, 2.4, 1.6, '#2a2430');
  });

  // 12 tail: rump to tip, its back down (the part points backwards).
  part(165, 30, 36, 62, true, (L) => {
    const p = shape([-18, -14, 20, -28, 62, -50, 110, -42, 150, -36, L + 22, -14, L + 32, 4, L + 6, 8, 150, 36, 100, 40, 56, 40, 24, 22, -4, 18, -20, 14, -24, -6, -18, -14]);
    fill(p, '#8a8593', '#4c4756', -50, 40);
    fur(p, [-24, -52, L + 34, 42], 1100, 0.12, 22, ['rgba(238,234,242,0.35)', 'rgba(34,28,40,0.45)'], 1.3, 0.35);
    bristle([20, -28, 62, -48, 110, -42, 150, -34, L + 24, -12], 200, 18, '#5d5868', 1.3, 0.9);
    bristle([L + 28, 6, 150, 36, 100, 40, 56, 40, 24, 22], 200, 17, '#615c6c', 1.3, 0.7);
  });

  // 13 spider abdomen: waist to tail, pointing back, so its back is down.
  part(168, 30, 90, 116, true, (L) => {
    // Spinnerets, under the hair of the end.
    for (const [x, y, a] of [[L + 33, 6, 0.1], [L + 30, 24, 0.42], [L + 21, 39, 0.72]]) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      fill(shape([-4, -8, 10, -8, 28, -5, 34, 0, 28, 5, 10, 8, -4, 8, -6, 2, -6, -2, -4, -8]), '#a8735a', '#3a2028', -8, 8);
      bristle([4, -6, 20, -3, 26, 0, 20, 3, 4, 6], 40, 8, '#8a6350', 0.8, 0.6);
      g.restore();
    }
    const p = shape([-6, -8, 8, -46, 54, -72, 106, -74, 162, -76, L + 36, -46, L + 34, -2, L + 32, 40, 150, 70, 100, 70, 46, 70, 6, 36, -6, 8, -10, 2, -10, -2, -6, -8]);
    fill(p, '#5a3a32', '#1d1016', -74, 70);
    g.save();
    g.clip(p);
    g.filter = 'blur(5px)';
    for (const [x, w] of [[56, 17], [96, 20], [136, 17]]) {
      g.strokeStyle = 'rgba(214,120,52,0.85)';
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(x + 18, -70);
      g.quadraticCurveTo(x - 10, -46, x + 6, -18);
      g.stroke();
      disc(x, -52, w * 0.5, w * 0.34, 'rgba(240,190,110,0.55)');
    }
    disc(96, 56, 90, 26, 'rgba(8,4,8,0.55)');
    g.restore();
    fur(p, [-12, -76, L + 26, 72], 2600, 0.25, 12, ['rgba(196,148,110,0.45)', 'rgba(20,10,14,0.6)', 'rgba(130,86,66,0.55)'], 1, 0.5);
    disc(74, -44, 36, 15, 'rgba(255,220,190,0.14)', -0.15);
    const edge = [-4, -12, 10, -46, 54, -70, 106, -74, 150, -72, L + 6, -62, L + 24, -38, L + 29, -10, L + 24, 22, L + 4, 50, 150, 68, 100, 71, 50, 68, 8, 38];
    bristle(edge, 620, 15, '#2a1718', 1.1, 0.9);
    bristle(edge, 140, 24, '#8a6350', 0.8, 0.9);
  });

  // 14 spider fore body with the eyes and the fangs.
  part(102, 26, 66, 66, false, (L) => {
    const p = shape([-18, -4, -16, -30, 16, -42, 50, -40, 80, -40, 106, -30, 116, -8, 124, 8, 112, 24, 88, 26, 60, 32, 20, 34, -2, 24, -16, 16, -20, 8, -18, -4]);
    fill(p, '#4c322c', '#190e13', -42, 34);
    fur(p, [-22, -44, 126, 36], 900, 0.3, 11, ['rgba(190,142,106,0.4)', 'rgba(18,8,12,0.6)'], 1, 0.5);
    disc(42, -24, 30, 9, 'rgba(255,215,185,0.16)', -0.08);
    bristle([-16, -16, 8, -40, 50, -40, 82, -40, 106, -28], 220, 13, '#2c1a1a', 1, -0.7);
    const fang = shape([96, 4, 118, 0, 138, 12, 140, 30, 142, 40, 134, 46, 126, 44, 118, 30, 102, 24, 92, 20, 90, 8, 96, 4]);
    fill(fang, '#8e3428', '#35100f', 0, 46);
    fur(fang, [90, 0, 144, 46], 160, 1.1, 8, ['rgba(220,160,120,0.45)', 'rgba(20,6,8,0.6)'], 0.9, 0.4);
    stroke([130, 42, 138, 56, 134, 62, 122, 62], 6, '#160a0c');
    stroke([131, 43, 137, 54, 133, 59, 124, 60], 1.6, 'rgba(255,235,210,0.6)');
    for (const [x, y, r] of [[100, -20, 9.5], [112, -6, 7.5], [88, -30, 5.5], [104, -33, 4], [116, -18, 4], [76, -36, 3.4]]) {
      disc(x, y, r + 1.8, r + 1.8, '#0b0508');
      disc(x, y, r, r, '#2a0a12');
      disc(x + r * 0.15, y + r * 0.2, r * 0.62, r * 0.62, '#6e1420');
      disc(x - r * 0.32, y - r * 0.36, r * 0.3, r * 0.26, '#fff');
    }
    const palp = shape([90, 22, 108, 26, 124, 36, 130, 50, 134, 58, 128, 64, 122, 60, 116, 48, 102, 40, 88, 36, 82, 32, 82, 24, 90, 22]);
    fill(palp, '#3b241f', '#190d10', 22, 64);
    bristle([90, 22, 118, 32, 132, 56], 90, 9, '#3a2220', 0.9, 0.4);
  });

  // 15 femur, 16 tibia of the spider, both hairy and banded.
  const spiderLeg = (L, thick, thin, bands, rim = false) => {
    const p = shape([-8, -thick * 0.7, 10, -thick * 1.25, L * 0.55, -thick * 1.15, L * 0.8, -thin * 1.3, L * 0.9, -thin, L + 6, -thin * 1.3, L + 8, 0, L + 6, thin * 1.3, L * 0.9, thin, L * 0.8, thin * 1.3, L * 0.55, thick * 1.1, 10, thick * 1.25, -8, thick * 0.7, -14, 6, -14, -6, -8, -thick * 0.7]);
    fill(p, '#553730', '#1c1014', -thick, thick);
    g.save();
    g.clip(p);
    for (const [at, w] of bands) { g.fillStyle = 'rgba(206,128,66,0.75)'; g.fillRect(L * at, -thick * 1.5, w, thick * 3); }
    g.restore();
    fur(p, [-14, -thick * 1.4, L + 10, thick * 1.4], L * 5, 0.05, 9, ['rgba(198,150,112,0.45)', 'rgba(14,6,10,0.6)'], 0.9, 0.35);
    stroke([6, -thick * 0.55, L * 0.4, -thick * 0.6, L * 0.6, -thick * 0.4, L * 0.9, -thin * 0.4], 2, 'rgba(255,215,190,0.25)');
    for (const side of [-1, 1]) {
      const edge = [0, side * thick, L * 0.5, side * thick, L * 0.85, side * thin, L, side * thin];
      bristle(side > 0 ? [edge[6], edge[7], edge[4], edge[5], edge[2], edge[3], edge[0], edge[1]] : edge, L * 0.9, 12, '#261516', 0.9, side < 0 ? 0.6 : -0.6);
      bristle(side > 0 ? [edge[6], edge[7], edge[4], edge[5], edge[2], edge[3], edge[0], edge[1]] : edge, L * 0.12, 22, '#76523f', 0.8, side < 0 ? 0.6 : -0.6);
    }
    if (rim) stroke([-6, -thick * 0.8, L * 0.35, -thick * 1.35, L * 0.65, -thick * 0.9, L + 2, -thin * 1.1], 2.6, 'rgba(240,190,140,0.55)');
  };
  part(165, 28, 24, 44, false, (L) => spiderLeg(L, 15, 9, [[0.68, 14]]));
  part(186, 24, 24, 38, false, (L) => spiderLeg(L, 10, 4.5, [[0.12, 12], [0.55, 11]]));

  // 17 beetle shell: tail to neck.
  part(270, 30, 30, 100, false, (L) => {
    const belly = shape([0, 6, 40, 44, 120, 52, 180, 48, 240, 44, 270, 24, 286, 0, 200, 0, 90, 0, 0, 6]);
    fill(belly, '#3a2b3c', '#150f1c', 0, 52);
    for (let x = 60; x < 240; x += 34) stroke([x, 16, x - 8, 30, x - 6, 40, x + 2, 48], 3, 'rgba(0,0,0,0.5)');
    const shell = shape([-24, 14, -26, -46, 56, -88, 138, -86, 200, -84, 232, -60, 240, -30, 246, -2, 242, 16, 226, 22, 160, 30, 60, 34, -24, 14]);
    fill(shell, '#35b89c', '#14384e', -88, 34);
    g.save();
    g.clip(shell);
    g.filter = 'blur(12px)';
    disc(90, -56, 80, 18, 'rgba(160,255,214,0.75)', -0.1);
    disc(160, -18, 90, 16, 'rgba(96,70,190,0.55)');
    disc(60, 22, 110, 16, 'rgba(10,8,26,0.6)');
    g.filter = 'none';
    for (let i = 0; i < 500; i++) disc(rnd(-24, 242), rnd(-88, 34), 1.4, 1.2, rnd() > 0.5 ? 'rgba(220,255,240,0.22)' : 'rgba(0,20,30,0.3)');
    for (const y of [-52, -26, 0]) stroke([-18, y + 22, 40, y - 14, 140, y - 14, 232, y + 6], 1.8, 'rgba(6,30,42,0.55)');
    g.restore();
    stroke([20, -46, 60, -74, 120, -76, 170, -70], 6, 'rgba(255,255,255,0.55)');
    const collar = shape([226, -58, 262, -62, 292, -40, 294, -8, 294, 14, 276, 26, 246, 24, 232, 20, 244, 0, 240, -28, 238, -44, 232, -52, 226, -58]);
    fill(collar, '#2b8f86', '#10283c', -62, 26);
    stroke([246, -50, 268, -48, 280, -34, 282, -18], 4, 'rgba(220,255,240,0.6)');
  });

  // 18 beetle head with horn, mandibles and antennae.
  part(90, 26, 92, 92, false, (L) => {
    stroke([56, -22, 80, -60, 110, -78, 144, -74], 4, '#141c28');
    for (const [x, y] of [[144, -74], [132, -77], [120, -76]]) disc(x, y, 6, 4.5, '#c9862e', 0.2);
    const head = shape([-14, -10, -10, -34, 22, -38, 46, -32, 70, -26, 84, -10, 82, 8, 80, 24, 52, 32, 26, 30, 0, 28, -18, 12, -14, -10]);
    fill(head, '#2f8a82', '#0f2134', -38, 32);
    const horn = shape([34, -30, 46, -54, 58, -70, 86, -76, 72, -62, 68, -48, 66, -26, 56, -22, 42, -22, 34, -30]);
    fill(horn, '#2a5a66', '#101c2c', -76, -22);
    stroke([46, -40, 54, -60, 64, -70, 78, -74], 2.4, 'rgba(200,255,240,0.6)');
    disc(56, -6, 15, 14, '#0a0e16');
    disc(57, -5, 11.5, 10.5, '#3b1f52');
    disc(51, -11, 4, 3.4, 'rgba(255,255,255,0.9)');
    for (const s of [0, 1]) stroke([74, 12 + s * 12, 94, 14 + s * 16, 104, 28 + s * 8, 98, 40 + s * 6], 7 - s * 2, s ? '#101824' : '#3a2a1c');
  });

  // 19, 20 beetle leg.
  part(90, 18, 20, 30, false, (L) => {
    const p = shape([-10, -9, 6, -18, 40, -16, 66, -11, L, -9, L + 12, -2, L + 8, 6, L - 2, 12, 60, 12, 30, 18, 4, 14, -12, 10, -14, 0, -10, -9]);
    fill(p, '#2c6f74', '#0f1c2c', -18, 18);
    stroke([8, -10, 30, -11, 50, -9, 76, -4], 3, 'rgba(190,255,230,0.55)');
    bristle([10, 16, 40, 18, 70, 12], 26, 8, '#14202c', 1.4, 0.6);
  });
  part(102, 16, 18, 24, false, (L) => {
    const p = shape([-8, -10, 14, -12, 60, -7, L - 6, -5, L + 8, -4, L + 10, 4, L - 2, 6, 66, 7, 30, 11, 2, 11, -12, 8, -14, -6, -8, -10]);
    fill(p, '#285a66', '#0d1826', -12, 11);
    for (let x = 26; x < 90; x += 16) stroke([x, 6, x + 3, 10, x + 5, 13, x + 8, 16], 2.6, '#101a26');
    stroke([6, -6, 30, -7, 60, -4, 90, -2], 2, 'rgba(190,255,230,0.45)');
  });

  // 21, 22 the near legs of the spider.
  part(165, 28, 24, 44, false, (L) => spiderLeg(L, 15, 9, [[0.68, 14]], true));
  part(186, 24, 24, 38, false, (L) => spiderLeg(L, 10, 4.5, [[0.12, 12], [0.55, 11]], true));

  return { canvas, parts };
}
