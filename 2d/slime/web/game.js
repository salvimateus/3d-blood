// Gosma: look, sound and controls. The rules are in src/game.blood.
const GAME = {
  title: 'Gosma',
  theme: 3,
  gooSize: 0.13,
  gooLevel: 1.7,
  tools: [{ name: 'Bote (espaço)', action: 2 }],
  keys: { Space: 2, ShiftLeft: 1, KeyF: 1 },
  bumpers: false,
  hints: {
    mouse: 'Segure o clique ou use WASD: rasteja e gruda · espaço dá o bote · Shift solta · R recomeça',
    pad: 'Analógico: rasteja · A dá o bote · B solta · Y recomeça · Menu pausa',
    touch: 'Segure onde quer que ela vá · botão: bote',
  },
  input(input, game) {
    // On the controller A lunges and B lets go.
    if (game.device === 'pad') input[12] = input[12] & 2 ? 1 : 0;
  },
  pad(pad, fresh) {
    if (fresh & 1) dispatchEvent(new CustomEvent('lunge'));
  },
  hud(state) {
    const left = state.hud[18];
    return `Chaves dentro dela: ${state.hud[16]} de 3<div class="bar"><i style="transform:scaleX(${left})"></i></div>`
      + `<small>Corpo: ${Math.round(left * 100)}% · ${Math.round(state.hud[2]).toLocaleString('pt-BR')} partículas</small>`
      + `<small>${state.hud[17] > 0.5 ? 'O ralo abriu: escorra por ele' : 'O ralo abre com as três chaves'}</small>`;
  },
  banner(state) {
    if (state.hud[19] > 0.5) return 'Ela escorreu pelo ralo. Fuga completa!';
    return state.hud[20] > 0.5 ? 'O sal secou a criatura. R recomeça.' : '';
  },
  sound(sound, state, game) {
    const x = state.hud[7];
    const moved = Math.abs(x - (game.memory.x ?? x)) + Math.abs(state.hud[8] - (game.memory.y ?? state.hud[8]));
    game.memory.x = x;
    game.memory.y = state.hud[8];
    sound.ambient(0.012, 0, Math.min(0.2, moved * 9), 240 + Math.random() * 160);
    if (moved > 0.008 && state.hud[9] > 0.03) sound.burst('squelch', 180 + Math.random() * 220, 0.1 + moved * 4, 0.16, 5, 0.22);
    if (Math.random() < 0.004) sound.tone('drip', 1300 + Math.random() * 500, 500, 0.05, 0.12);
    for (let i = 0; i < state.events.length; i += 3) {
      const [kind] = state.events.slice(i, i + 1);
      if (kind === 3) sound.burst('gurgle', 140 + Math.random() * 120, 0.35, 0.3, 6, 0.12);
      else if (kind === 4) sound.tone('lock', 200, 60, 0.3, 0.5, 'square');
      else if (kind === 5) sound.burst('lunge', 420, 0.5, 0.35, 3, 0.2);
      else if (kind === 6) sound.burst('sizzle', 4200, 0.14, 0.18, 1, 0.07);
      else if (kind === 7) [392, 523, 659].forEach((f, k) => setTimeout(() => sound.tone(`key${k}`, f, f * 1.01, 0.14, 0.35, 'triangle'), k * 90));
    }
  },
  decorate(g, state, time, game, pointer) {
    drawSewer(g, state, time);
    drawTrail(g, state, game);
    for (let i = 1; i < state.bodyCount; i++) {
      const [kind, x, y, a, mode] = state.bodies.subarray(i * 8, i * 8 + 5);
      if (mode === 3) continue;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      // What is inside the body shows through it, dimmed and tinted.
      g.globalAlpha = 0.82;
      drawThing(g, kind, time);
      g.restore();
    }
    drawEyes(g, state, time, game, pointer);
    if (game.device !== 'touch') {
      g.strokeStyle = 'rgb(220 255 180 / 0.8)';
      g.lineWidth = 0.025;
      g.beginPath();
      g.arc(pointer.x, pointer.y, 0.1, 0, 7);
      g.stroke();
    }
  },
};

function drawThing(g, kind, time) {
  if (kind === 20) {
    g.strokeStyle = '#ffd34d';
    g.fillStyle = '#ffd34d';
    g.shadowColor = '#ffb300';
    g.shadowBlur = 18 + 8 * Math.sin(time * 4);
    g.lineCap = 'round';
    g.lineWidth = 0.055;
    g.beginPath();
    g.arc(-0.15, 0, 0.075, 0, 7);
    g.moveTo(-0.08, 0);
    g.lineTo(0.16, 0);
    g.moveTo(0.08, 0);
    g.lineTo(0.08, -0.085);
    g.moveTo(0.15, 0);
    g.lineTo(0.15, -0.095);
    g.stroke();
  } else if (kind === 21) {
    g.fillStyle = '#d9cfb4';
    g.beginPath();
    g.arc(0, 0.03, 0.17, 0, 7);
    g.fill();
    g.fillRect(-0.09, -0.19, 0.18, 0.13);
    g.fillStyle = '#1c1a12';
    for (const x of [-0.065, 0.065]) {
      g.beginPath();
      g.arc(x, 0.02, 0.048, 0, 7);
      g.fill();
    }
    g.fillRect(-0.012, -0.075, 0.024, 0.045);
    for (const x of [-0.05, 0, 0.05]) g.fillRect(x, -0.19, 0.012, 0.07);
  } else if (kind === 22) {
    g.fillStyle = '#e6ddc2';
    g.fillRect(-0.19, -0.032, 0.38, 0.064);
    for (const x of [-0.2, 0.2]) for (const y of [-0.042, 0.042]) {
      g.beginPath();
      g.arc(x, y, 0.052, 0, 7);
      g.fill();
    }
  } else if (kind === 23) {
    g.fillStyle = '#eee6da';
    g.beginPath();
    g.arc(0, 0, 0.115, 0, 7);
    g.fill();
    g.strokeStyle = '#b3453c';
    g.lineWidth = 0.008;
    g.beginPath();
    g.moveTo(-0.11, 0.02);
    g.quadraticCurveTo(-0.05, 0.05, -0.02, 0.01);
    g.moveTo(-0.08, -0.07);
    g.lineTo(-0.01, -0.03);
    g.stroke();
    g.fillStyle = '#6b8f3a';
    g.beginPath();
    g.arc(0.045, 0, 0.055, 0, 7);
    g.fill();
    g.fillStyle = '#10100c';
    g.beginPath();
    g.arc(0.055, 0, 0.028, 0, 7);
    g.fill();
  } else if (kind === 24) {
    g.fillStyle = '#aab2b8';
    g.fillRect(-0.22, -0.018, 0.34, 0.036);
    g.beginPath();
    g.ellipse(0.17, 0, 0.085, 0.052, 0, 0, 7);
    g.fill();
  }
}

// Brackets, the drain pipe and the glint of the jar.
function drawSewer(g, state, time) {
  g.fillStyle = '#20241f';
  g.fillRect(14.1, 0, 0.9, 0.55);
  g.strokeStyle = '#596055';
  g.lineWidth = 0.09;
  g.strokeRect(14.1, -0.1, 0.9, 0.7);
  if (state.hud[17] > 0.5) {
    const glow = g.createRadialGradient(14.55, 0.5, 0, 14.55, 0.5, 0.9);
    glow.addColorStop(0, `rgb(150 255 90 / ${0.35 + 0.15 * Math.sin(time * 5)})`);
    glow.addColorStop(1, 'rgb(150 255 90 / 0)');
    g.fillStyle = glow;
    g.fillRect(13.6, 0, 1.9, 1.5);
  }
  g.fillStyle = 'rgb(200 240 255 / 0.09)';
  g.fillRect(10.2, 3.82, 1.6, 0.95);
  g.fillStyle = 'rgb(230 250 255 / 0.3)';
  g.fillRect(10.25, 3.95, 0.035, 0.65);
}

// The slime it leaves on what it crawls over, on a canvas of its own that dries slowly.
let trail = null;
function drawTrail(g, state, game) {
  if (!trail || game.memory.trail !== trail) {
    trail = document.createElement('canvas');
    trail.width = 960;
    trail.height = 540;
    game.memory.trail = trail;
  }
  const t = trail.getContext('2d');
  t.globalCompositeOperation = 'destination-out';
  t.fillStyle = 'rgb(0 0 0 / 0.004)';
  t.fillRect(0, 0, 960, 540);
  t.globalCompositeOperation = 'source-over';
  t.fillStyle = 'rgb(130 175 40 / 0.02)';
  for (let i = 0; i < state.gooCount; i += 37) {
    const x = state.goo[i * 4];
    const y = state.goo[i * 4 + 1];
    if (Math.hypot(state.goo[i * 4 + 2], state.goo[i * 4 + 3]) < 0.25) {
      t.beginPath();
      t.arc(x * 60, 540 - y * 60, 2.4, 0, 7);
      t.fill();
    }
  }
  g.save();
  g.scale(1 / 60, -1 / 60);
  g.translate(0, -540);
  g.drawImage(trail, 0, 0);
  g.restore();
}

function drawEyes(g, state, time, game, pointer) {
  if (state.hud[2] < 300) return;
  const [x, y, hx, hy] = [state.hud[21], state.hud[22], state.hud[23], state.hud[24]];
  const eyes = (game.memory.eyes ??= [{ x, y, vx: 0, vy: 0 }, { x, y, vx: 0, vy: 0 }]);
  eyes.forEach((eye, k) => {
    // Each stalk sways on a soft spring above the head.
    const tx = x + hx * (0.16 + k * 0.14) - 0.12 + k * 0.1 + Math.sin(time * 2.1 + k * 2) * 0.05;
    const ty = y + 0.34 - k * 0.05 + hy * 0.15 + Math.sin(time * 2.7 + k) * 0.035;
    eye.vx = (eye.vx + (tx - eye.x) * 0.05) * 0.82;
    eye.vy = (eye.vy + (ty - eye.y) * 0.05) * 0.82;
    eye.x += eye.vx;
    eye.y += eye.vy;
    const bx = x - 0.12 + k * 0.14 - hx * 0.08;
    const by = y - 0.06;
    g.strokeStyle = '#4a6414';
    g.lineCap = 'round';
    g.lineWidth = 0.085;
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo(bx + hx * 0.05, (by + eye.y) / 2 + 0.08, eye.x, eye.y);
    g.stroke();
    g.strokeStyle = 'rgb(190 225 80 / 0.6)';
    g.lineWidth = 0.025;
    g.stroke();
    const r = 0.095 - k * 0.012;
    g.fillStyle = '#d8d98a';
    g.beginPath();
    g.arc(eye.x, eye.y, r, 0, 7);
    g.fill();
    const look = Math.atan2(pointer.y - eye.y, pointer.x - eye.x);
    g.fillStyle = '#7a1608';
    g.beginPath();
    g.ellipse(eye.x + Math.cos(look) * r * 0.4, eye.y + Math.sin(look) * r * 0.4, r * 0.55, r * 0.5, 0, 0, 7);
    g.fill();
    g.fillStyle = '#0a0602';
    g.beginPath();
    g.ellipse(eye.x + Math.cos(look) * r * 0.48, eye.y + Math.sin(look) * r * 0.48, r * 0.16, r * 0.4, 0, 0, 7);
    g.fill();
    g.fillStyle = 'rgb(255 255 240 / 0.85)';
    g.beginPath();
    g.arc(eye.x - r * 0.35, eye.y + r * 0.35, r * 0.18, 0, 7);
    g.fill();
  });
}
