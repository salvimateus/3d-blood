// All the drawing is made here, in code: the parts of the robot, the joints, the balls and the layers of the place.
// Sprites use meters, x forward and z up, with the joint of the part at (0, 0).
const PPM = 420;
const INK = '#14202e';
const TEAL = ['#6fe0cf', '#2bb3a3', '#14766f'];
const CREAM = ['#fff6df', '#f0dcb4', '#b99d74'];
const CORAL = ['#ffb27a', '#f2723c', '#a93f1d'];
const DARK = ['#56657a', '#2c394b', '#141c28'];

function canvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

// A sprite that covers x0..x1 and z0..z1 meters around its joint.
function sprite(x0, x1, z0, z1, paint) {
  const c = canvas(Math.ceil((x1 - x0) * PPM), Math.ceil((z1 - z0) * PPM));
  const g = c.getContext('2d');
  g.setTransform(PPM, 0, 0, -PPM, -x0 * PPM, z1 * PPM);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  paint(g);
  return { image: c, x0, x1, z0, z1 };
}

// Fill with a light from the upper front, an ink outline and a bright rim on the lit side.
function shell(g, path, tones, x0, z0, x1, z1) {
  const fill = g.createLinearGradient(x1, z1, x0, z0);
  fill.addColorStop(0, tones[0]);
  fill.addColorStop(0.45, tones[1]);
  fill.addColorStop(1, tones[2]);
  g.beginPath();
  path(g);
  g.fillStyle = fill;
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 0.016;
  g.translate(-0.009, -0.009);
  g.beginPath();
  path(g);
  g.stroke();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 0.011;
  g.beginPath();
  path(g);
  g.stroke();
}

function capsule(ax, az, ar, bx, bz, br) {
  return (g) => {
    const angle = Math.atan2(bz - az, bx - ax);
    g.arc(ax, az, ar, angle + Math.PI / 2, angle - Math.PI / 2 + Math.PI * 2);
    g.arc(bx, bz, br, angle - Math.PI / 2, angle + Math.PI / 2);
    g.closePath();
  };
}

function disc(g, x, z, r, tones) {
  const fill = g.createRadialGradient(x + r * 0.35, z + r * 0.4, r * 0.1, x, z, r);
  fill.addColorStop(0, tones[0]);
  fill.addColorStop(0.6, tones[1]);
  fill.addColorStop(1, tones[2]);
  g.beginPath();
  g.arc(x, z, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 0.01;
  g.stroke();
}

function line(g, points, width, color) {
  g.beginPath();
  points.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function glow(g, x, z, r, color) {
  const fill = g.createRadialGradient(x, z, 0, x, z, r);
  fill.addColorStop(0, color);
  fill.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, z, r, 0, Math.PI * 2);
  g.fill();
}

function robotParts() {
  return {
    pelvis: sprite(-0.17, 0.17, -0.14, 0.2, (g) => {
      shell(g, capsule(0, 0.11, 0.1, 0, -0.01, 0.108), TEAL, -0.12, -0.12, 0.12, 0.2);
      shell(g, (p) => p.roundRect(-0.112, 0.03, 0.224, 0.055, 0.02), CREAM, -0.11, 0.03, 0.11, 0.085);
      disc(g, 0.055, 0.058, 0.017, CORAL);
    }),
    torso: sprite(-0.24, 0.2, -0.08, 0.32, (g) => {
      shell(g, (p) => p.roundRect(-0.205, 0.02, 0.11, 0.2, 0.04), DARK, -0.2, 0, -0.1, 0.22);
      line(g, [[-0.18, 0.07], [-0.13, 0.07]], 0.012, '#8fa3bd');
      line(g, [[-0.18, 0.11], [-0.13, 0.11]], 0.012, '#8fa3bd');
      shell(g, (p) => {
        p.moveTo(-0.09, -0.04);
        p.bezierCurveTo(-0.17, 0.08, -0.16, 0.26, -0.04, 0.29);
        p.bezierCurveTo(0.1, 0.3, 0.17, 0.2, 0.15, 0.09);
        p.bezierCurveTo(0.14, 0.02, 0.09, -0.05, 0.0, -0.06);
        p.closePath();
      }, TEAL, -0.13, -0.05, 0.14, 0.28);
      shell(g, (p) => {
        p.moveTo(0.03, 0.24);
        p.bezierCurveTo(0.12, 0.24, 0.155, 0.17, 0.142, 0.09);
        p.bezierCurveTo(0.13, 0.03, 0.09, 0.0, 0.04, 0.0);
        p.bezierCurveTo(0.0, 0.07, 0.0, 0.18, 0.03, 0.24);
        p.closePath();
      }, CREAM, 0, 0, 0.15, 0.25);
      disc(g, 0.075, 0.13, 0.042, DARK);
      disc(g, 0.075, 0.13, 0.026, CORAL);
      glow(g, 0.075, 0.13, 0.07, 'rgba(255,170,90,0.55)');
      for (const [x, z] of [[-0.09, 0.02], [-0.1, 0.22], [-0.02, -0.02]]) disc(g, x, z, 0.008, CREAM);
    }),
    head: sprite(-0.19, 0.22, -0.02, 0.45, (g) => {
      line(g, [[-0.03, 0.27], [-0.07, 0.37]], 0.014, INK);
      glow(g, -0.072, 0.385, 0.06, 'rgba(255,160,80,0.7)');
      disc(g, -0.072, 0.385, 0.024, CORAL);
      shell(g, (p) => p.roundRect(-0.05, -0.01, 0.1, 0.09, 0.025), DARK, -0.05, 0, 0.05, 0.08);
      shell(g, (p) => p.roundRect(-0.13, 0.055, 0.27, 0.235, [0.11, 0.12, 0.07, 0.085]), CREAM, -0.13, 0.05, 0.14, 0.29);
      shell(g, (p) => p.roundRect(-0.005, 0.115, 0.158, 0.103, 0.05), DARK, 0, 0.11, 0.15, 0.22);
      glow(g, 0.095, 0.166, 0.07, 'rgba(110,240,255,0.75)');
      disc(g, 0.095, 0.166, 0.026, ['#ffffff', '#8ff4ff', '#27b7d6']);
      disc(g, -0.07, 0.165, 0.045, TEAL);
      disc(g, -0.07, 0.165, 0.018, DARK);
      line(g, [[-0.08, 0.262], [0.03, 0.272]], 0.016, TEAL[1]);
    }),
    upperarm: sprite(-0.09, 0.09, -0.34, 0.09, (g) => {
      shell(g, capsule(0, 0, 0.064, 0, -0.27, 0.042), TEAL, -0.06, -0.3, 0.06, 0.06);
      line(g, [[-0.04, -0.1], [0.045, -0.105]], 0.012, CREAM[1]);
    }),
    forearm: sprite(-0.11, 0.12, -0.34, 0.07, (g) => {
      shell(g, capsule(0, 0, 0.042, 0, -0.17, 0.06), CREAM, -0.06, -0.22, 0.06, 0.04);
      shell(g, (p) => p.roundRect(-0.062, -0.2, 0.124, 0.042, 0.015), CORAL, -0.06, -0.2, 0.06, -0.16);
      shell(g, (p) => p.roundRect(-0.052, -0.31, 0.115, 0.105, 0.045), DARK, -0.05, -0.31, 0.06, -0.2);
      line(g, [[0.02, -0.265], [0.058, -0.262]], 0.01, '#8fa3bd');
    }),
    thigh: sprite(-0.11, 0.11, -0.48, 0.1, (g) => {
      shell(g, capsule(0, 0, 0.082, 0, -0.42, 0.052), TEAL, -0.08, -0.44, 0.08, 0.08);
      shell(g, (p) => p.roundRect(0.0, -0.3, 0.055, 0.17, 0.027), CREAM, 0, -0.3, 0.06, -0.13);
    }),
    shin: sprite(-0.11, 0.11, -0.47, 0.09, (g) => {
      shell(g, (p) => {
        p.moveTo(-0.045, 0.02);
        p.bezierCurveTo(-0.095, -0.12, -0.062, -0.3, -0.038, -0.41);
        p.lineTo(0.046, -0.41);
        p.bezierCurveTo(0.066, -0.27, 0.074, -0.1, 0.045, 0.02);
        p.closePath();
      }, CREAM, -0.08, -0.42, 0.08, 0.03);
      shell(g, (p) => p.roundRect(-0.052, -0.375, 0.108, 0.045, 0.02), DARK, -0.05, -0.38, 0.05, -0.33);
      shell(g, (p) => p.ellipse(0.04, 0.0, 0.043, 0.06, 0, 0, Math.PI * 2), CORAL, 0, -0.06, 0.08, 0.06);
    }),
    foot: sprite(-0.1, 0.19, -0.09, 0.08, (g) => {
      shell(g, (p) => {
        p.moveTo(-0.062, 0.035);
        p.quadraticCurveTo(-0.075, -0.05, -0.04, -0.056);
        p.lineTo(0.13, -0.056);
        p.quadraticCurveTo(0.17, -0.052, 0.152, -0.015);
        p.quadraticCurveTo(0.12, 0.02, 0.05, 0.025);
        p.quadraticCurveTo(0.02, 0.06, -0.03, 0.055);
        p.closePath();
      }, CORAL, -0.07, -0.06, 0.16, 0.06);
      line(g, [[-0.048, -0.043], [0.135, -0.043]], 0.018, DARK[1]);
    }),
    joint: sprite(-0.075, 0.075, -0.075, 0.075, (g) => {
      disc(g, 0, 0, 0.052, DARK);
      disc(g, 0, 0, 0.028, CORAL);
      disc(g, 0, 0, 0.009, CREAM);
    }),
  };
}

function propParts() {
  return {
    ball: sprite(-0.15, 0.15, -0.15, 0.15, (g) => {
      disc(g, 0, 0, 0.13, ['#ffe08a', '#f2b134', '#a96a12']);
      line(g, [[-0.125, 0.0], [-0.04, 0.035], [0.04, 0.035], [0.125, 0.0]], 0.018, '#7c4a10');
      line(g, [[0, 0.128], [0.028, 0], [0, -0.128]], 0.014, '#7c4a10');
      glow(g, 0.045, 0.055, 0.05, 'rgba(255,255,255,0.8)');
    }),
    shade: sprite(-0.5, 0.5, -0.12, 0.12, (g) => {
      g.save();
      g.scale(1, 0.2);
      glow(g, 0, 0, 0.5, 'rgba(8,14,24,0.55)');
      g.restore();
    }),
    bag: sprite(-0.24, 0.24, -0.82, 0.06, (g) => {
      line(g, [[0, 0.05], [0, -0.16]], 0.022, DARK[1]);
      shell(g, (p) => p.roundRect(-0.17, -0.78, 0.34, 0.64, 0.12), CORAL, -0.17, -0.78, 0.17, -0.14);
      for (const z of [-0.3, -0.62]) line(g, [[-0.165, z], [0.165, z]], 0.035, CREAM[1]);
      disc(g, 0, -0.46, 0.075, CREAM);
      disc(g, 0, -0.46, 0.035, CORAL);
    }),
  };
}

// ---- Layers of the place, each tiling sideways. ----

function random(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function skyLayer() {
  const c = canvas(64, 1024);
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 1024);
  sky.addColorStop(0, '#1c2f55');
  sky.addColorStop(0.45, '#4f6f9c');
  sky.addColorStop(0.72, '#e8a57c');
  sky.addColorStop(1, '#ffd9a0');
  g.fillStyle = sky;
  g.fillRect(0, 0, 64, 1024);
  return c;
}

// Hills and a far city under the evening sky.
function farLayer() {
  const c = canvas(2048, 768);
  const g = c.getContext('2d');
  const next = random(11);
  const sun = g.createRadialGradient(1500, 330, 20, 1500, 330, 330);
  sun.addColorStop(0, 'rgba(255,240,200,0.95)');
  sun.addColorStop(0.12, 'rgba(255,214,150,0.7)');
  sun.addColorStop(1, 'rgba(255,190,130,0)');
  g.fillStyle = sun;
  g.fillRect(1100, 0, 800, 700);
  const ridge = (base, height, color, waves) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 768);
    for (let x = 0; x <= 2048; x += 8) {
      const a = (x / 2048) * Math.PI * 2;
      g.lineTo(x, base - height * (0.6 * Math.sin(a * waves) + 0.4 * Math.sin(a * waves * 2.7 + 1.3)));
    }
    g.lineTo(2048, 768);
    g.fill();
  };
  ridge(500, 70, '#7d83ad', 3);
  for (let i = 0; i < 46; i += 1) {
    const x = next() * 1980;
    const w = 26 + next() * 46;
    const h = 60 + next() * 170;
    g.fillStyle = '#646b98';
    g.fillRect(x, 600 - h, w, h);
    g.fillStyle = 'rgba(255,214,150,0.55)';
    for (let k = 0; k < h / 22; k += 1) if (next() > 0.55) g.fillRect(x + 6 + next() * (w - 16), 610 - h + k * 22, 6, 8);
  }
  ridge(600, 45, '#4f567f', 5);
  return c;
}

// The workshop wall: pillars, arches with windows, pipes and lamps.
function midLayer() {
  const c = canvas(2048, 1024);
  const g = c.getContext('2d');
  const next = random(29);
  const wall = g.createLinearGradient(0, 200, 0, 1024);
  wall.addColorStop(0, '#2d3a57');
  wall.addColorStop(1, '#1d2740');
  for (let i = 0; i < 4; i += 1) {
    const x = i * 512;
    g.fillStyle = wall;
    g.beginPath();
    g.rect(x, 250, 512, 774);
    g.moveTo(x + 100, 780);
    g.lineTo(x + 100, 500);
    g.arc(x + 270, 500, 170, Math.PI, 0);
    g.lineTo(x + 440, 780);
    g.closePath();
    g.fill('evenodd');
    g.strokeStyle = '#55668c';
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(x + 100, 780);
    g.lineTo(x + 100, 500);
    g.arc(x + 270, 500, 170, Math.PI, 0);
    g.lineTo(x + 440, 780);
    g.closePath();
    g.stroke();
    g.lineWidth = 8;
    for (const [ax, ay, bx, by] of [[270, 330, 270, 780], [100, 520, 440, 520], [100, 650, 440, 650]]) {
      g.beginPath();
      g.moveTo(x + ax, ay);
      g.lineTo(x + bx, by);
      g.stroke();
    }
    g.fillStyle = '#3a4a6d';
    g.fillRect(x + 6, 230, 54, 794);
    g.fillStyle = 'rgba(255,190,130,0.22)';
    g.fillRect(x + 54, 230, 6, 794);
    for (let y = 270; y < 1000; y += 90) {
      g.fillStyle = '#55668c';
      g.beginPath();
      g.arc(x + 32, y, 7, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = '#44557a';
  g.fillRect(0, 222, 2048, 34);
  g.fillStyle = '#b4613f';
  g.fillRect(0, 262, 2048, 16);
  for (let x = 40; x < 2048; x += 256) {
    g.fillStyle = '#7c3f2a';
    g.fillRect(x, 256, 22, 28);
  }
  for (let i = 0; i < 4; i += 1) {
    const x = i * 512 + 32;
    const lamp = g.createRadialGradient(x, 430, 4, x, 430, 170);
    lamp.addColorStop(0, 'rgba(255,222,150,0.75)');
    lamp.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = lamp;
    g.fillRect(x - 180, 260, 360, 350);
    g.fillStyle = '#ffe6b0';
    g.beginPath();
    g.arc(x, 430, 13, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 26; i += 1) {
    const x = next() * 1960;
    const size = 40 + next() * 60;
    g.fillStyle = next() > 0.5 ? '#243050' : '#2b3859';
    g.fillRect(x, 1024 - size - next() * 40, size * 1.2, size + 40);
  }
  return c;
}

function soilLayer() {
  const c = canvas(512, 512);
  const g = c.getContext('2d');
  const next = random(5);
  g.fillStyle = '#6a4a43';
  g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row += 1) {
    for (let col = -1; col < 5; col += 1) {
      const x = col * 128 + (row % 2) * 64;
      g.fillStyle = `hsl(${12 + next() * 12}, ${24 + next() * 10}%, ${28 + next() * 10}%)`;
      g.beginPath();
      g.roundRect(x + 4, row * 64 + 4, 120, 56, 10);
      g.fill();
      g.fillStyle = 'rgba(255,230,200,0.12)';
      g.fillRect(x + 12, row * 64 + 7, 104, 4);
    }
  }
  for (let i = 0; i < 900; i += 1) {
    g.fillStyle = next() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,220,180,0.1)';
    g.fillRect(next() * 512, next() * 512, 3, 3);
  }
  return c;
}

// The wooden planks of the walking surface.
function topLayer() {
  const c = canvas(512, 64);
  const g = c.getContext('2d');
  const next = random(17);
  for (let x = 0; x < 512; x += 128) {
    const wood = g.createLinearGradient(0, 0, 0, 64);
    wood.addColorStop(0, '#f3c27c');
    wood.addColorStop(0.18, '#d39a58');
    wood.addColorStop(1, '#8a5a33');
    g.fillStyle = wood;
    g.fillRect(x, 0, 128, 64);
    g.strokeStyle = 'rgba(80,45,20,0.55)';
    g.lineWidth = 2;
    for (let k = 0; k < 5; k += 1) {
      const y = 14 + next() * 40;
      g.beginPath();
      g.moveTo(x + 8, y);
      g.bezierCurveTo(x + 40, y - 6, x + 80, y + 6, x + 120, y);
      g.stroke();
    }
    g.fillStyle = '#3d2a1c';
    g.fillRect(x, 0, 3, 64);
    g.beginPath();
    g.arc(x + 16, 22, 4, 0, Math.PI * 2);
    g.arc(x + 112, 22, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#2a1c14';
  g.fillRect(0, 60, 512, 4);
  return c;
}
