// Aquário: look, sound and controls. The rules are in src/game.blood.
const GAME = {
  title: 'Aquário',
  theme: 1,
  tools: [
    { name: '1 Canhão' }, { name: '2 Mão' }, { name: '3 Brinquedo' },
    { name: 'Ondas (Z)', action: 1 }, { name: 'Ralo (X)', action: 4 }, { name: 'Bomba (C)', action: 2 },
  ],
  keys: { KeyZ: 1, KeyX: 4, KeyC: 2, KeyQ: 16, KeyE: 32 },
  hints: {
    mouse: 'Clique: canhão de água · A/D: barco · Q/E: inclina · Z ondas · X ralo · C bomba · R recomeça',
    pad: 'Esq.: barco · Dir.: mira · RT atira · LB/RB inclina · A ondas · X ralo · B bomba · Y recomeça',
    touch: 'Toque para atirar · botões: ondas, ralo, bomba',
  },
  // LB and RB tilt the tank here, so they do not change the tool.
  bumpers: false,
  pad(pad, fresh, pointer, dt) {
    pointer.x = Math.min(15.9, Math.max(0.1, pointer.x + pad.rx * dt * 7));
    pointer.y = Math.min(8.9, Math.max(0.1, pointer.y + pad.ry * dt * 7));
  },
  hud(state) {
    const level = Math.min(1, state.hud[23]);
    return `Água: ${Math.round(level * 100)}%<div class="bar"><i style="transform:scaleX(${level})"></i></div>`
      + `<small>${Math.round(state.hud[0]).toLocaleString('pt-BR')} gotas</small>`
      + `<small>${state.hud[17] > 0.5 ? 'ondas · ' : ''}${state.hud[18] > 0.5 ? 'ralo aberto · ' : ''}${state.hud[19] > 0.5 ? 'bomba ligada' : ''}</small>`;
  },
  sound(sound, state) {
    const [, , , energy, splash] = state.hud;
    sound.ambient(Math.sqrt(energy) * 0.1, splash * 0.00002, state.hud[20] * 0.22 + state.hud[18] * 0.14 + state.hud[19] * 0.08, state.hud[20] ? 1500 : 620);
    if (splash > 500) sound.burst('splash', 700 + Math.random() * 500, splash * 0.0001, 0.35, 1, 0.18);
    for (let i = 0; i < state.events.length; i += 3) {
      const [kind, strength] = state.events.slice(i, i + 2);
      if (kind === 2) sound.tone('knock', 180, 70, Math.min(0.3, strength * 0.05), 0.15, 'triangle');
      else if (kind === 3) sound.burst('plop', 300, 0.3, 0.2);
      else if (kind === 4) sound.tone('plug', 220, 70, 0.25, 0.35, 'square');
      else if (kind === 5) sound.tone('pump', 60, 130, 0.25, 0.4, 'sawtooth');
    }
  },
  decorate(g, state, time, game, pointer) {
    // The tank turns with the gravity, smoothly.
    game.tilt = (game.tilt ?? 0) * 0.8 + state.hud[16] * 0.2;

    // The wave piston: a plate that slides out of the left wall on two rods.
    for (let i = 0; i < state.bodyCount; i++) {
      if (state.bodies[i * 8] !== 7) continue;
      const face = state.bodies[i * 8 + 1] + 0.3;
      g.fillStyle = '#56616e';
      for (const y of [1.7, 3.6]) g.fillRect(0.9, y, Math.max(0, face - 0.9), 0.14);
      const steel = g.createLinearGradient(face - 0.16, 0, face, 0);
      steel.addColorStop(0, '#39434f');
      steel.addColorStop(0.7, '#aab6c4');
      steel.addColorStop(1, '#5a6572');
      g.fillStyle = steel;
      g.beginPath();
      g.roundRect(face - 0.16, 1.02, 0.16, 4.4, 0.06);
      g.fill();
    }
    // Glass shine and the rim of the tank.
    for (const x of [0.74, 15.14]) {
      g.fillStyle = 'rgb(255 255 255 / 0.16)';
      g.fillRect(x + 0.02, 1, 0.03, 6.7);
      g.fillStyle = '#b08a4a';
      g.fillRect(x - 0.03, 7.76, 0.22, 0.12);
    }
    // Pump pipe.
    const steel = g.createLinearGradient(13.82, 0, 14.24, 0);
    steel.addColorStop(0, '#3d4752');
    steel.addColorStop(0.35, '#aeb9c6');
    steel.addColorStop(1, '#333b45');
    const across = g.createLinearGradient(0, 8.66, 0, 8.3);
    across.addColorStop(0, '#3d4752');
    across.addColorStop(0.65, '#aeb9c6');
    across.addColorStop(1, '#333b45');
    g.fillStyle = steel;
    g.fillRect(13.82, 7.75, 0.42, 1.25);
    g.fillStyle = across;
    g.fillRect(14.2, 8.3, 1.8, 0.36);
    g.fillStyle = '#8a6a3a';
    for (const x of [14.22, 15.2]) g.fillRect(x, 8.27, 0.1, 0.42);
    g.fillRect(13.79, 8.24, 0.48, 0.1);
    g.fillStyle = state.hud[19] > 0.5 ? '#7dff9a' : '#c9d2da';
    g.fillRect(13.76, 7.7, 0.54, 0.14);

    for (let i = 0; i < state.bodyCount; i++) {
      const [kind, x, y, a] = state.bodies.subarray(i * 8, i * 8 + 4);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      if (kind === 6) drawDuck(g);
      else if (kind === 1) drawTug(g, state, a, time);
      else if (kind === 3) {
        g.fillStyle = '#9a6a34';
        g.fillRect(-0.23, -0.23, 0.46, 0.46);
        g.strokeStyle = '#5a3a1a';
        g.lineWidth = 0.055;
        g.strokeRect(-0.2, -0.2, 0.4, 0.4);
        g.beginPath();
        g.moveTo(-0.2, -0.2);
        g.lineTo(0.2, 0.2);
        g.moveTo(-0.2, 0.2);
        g.lineTo(0.2, -0.2);
        g.stroke();
      }
      g.restore();
    }
    drawCursor(g, pointer, game, 0.12);
  },
};

function drawDuck(g) {
  const body = g.createRadialGradient(-0.08, 0.1, 0.02, 0, 0, 0.32);
  body.addColorStop(0, '#fff3a0');
  body.addColorStop(1, '#e7a50c');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(-0.01, 0, 0.28, 0.18, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(-0.22, 0.04);
  g.lineTo(-0.36, 0.2);
  g.lineTo(-0.1, 0.12);
  g.fill();
  g.beginPath();
  g.arc(0.14, 0.17, 0.12, 0, 7);
  g.fill();
  g.fillStyle = '#e65f1a';
  g.beginPath();
  g.ellipse(0.29, 0.14, 0.08, 0.035, -0.1, 0, 7);
  g.fill();
  g.fillStyle = '#201408';
  g.beginPath();
  g.arc(0.17, 0.2, 0.022, 0, 7);
  g.fill();
  g.strokeStyle = '#c98a08';
  g.lineWidth = 0.02;
  g.beginPath();
  g.arc(-0.03, 0.02, 0.12, 3.6, 5.6);
  g.stroke();
}

function drawTug(g, state, angle, time) {
  const side = state.hud[22];
  g.save();
  g.scale(side, 1);
  // Hull.
  const paint = g.createLinearGradient(0, 0.25, 0, -0.25);
  paint.addColorStop(0, '#e2533a');
  paint.addColorStop(1, '#7d1f18');
  g.fillStyle = paint;
  g.beginPath();
  g.moveTo(-0.9, 0.27);
  g.lineTo(0.98, 0.3);
  g.quadraticCurveTo(0.82, -0.22, 0.5, -0.23);
  g.lineTo(-0.55, -0.23);
  g.quadraticCurveTo(-0.82, -0.16, -0.9, 0.27);
  g.fill();
  g.fillStyle = '#f4ead5';
  g.fillRect(-0.9, 0.2, 1.86, 0.07);
  // Cabin.
  g.fillStyle = '#efe6d2';
  g.fillRect(-0.62, 0.27, 0.55, 0.3);
  g.fillStyle = '#2f5d7c';
  g.fillRect(-0.55, 0.37, 0.16, 0.13);
  g.fillRect(-0.32, 0.37, 0.16, 0.13);
  g.fillStyle = '#c23b2a';
  g.fillRect(-0.68, 0.57, 0.67, 0.07);
  g.fillStyle = '#2b2d33';
  g.fillRect(-0.5, 0.64, 0.15, 0.24);
  g.fillStyle = 'rgb(230 230 230 / 0.35)';
  for (let k = 0; k < 4; k++) {
    const t = (time * 0.7 + k / 4) % 1;
    g.beginPath();
    g.arc(-0.43 - t * 0.5, 0.92 + t * 0.55, 0.05 + t * 0.12, 0, 7);
    g.globalAlpha = 1 - t;
    g.fill();
  }
  g.globalAlpha = 1;
  g.restore();
  // Cannon.
  g.save();
  g.translate(0, 0.34);
  g.rotate(state.hud[21] - angle);
  g.fillStyle = '#c9a04a';
  g.fillRect(0, -0.07, 0.5, 0.14);
  g.fillStyle = '#8a6a28';
  g.fillRect(0.44, -0.095, 0.09, 0.19);
  g.restore();
  g.fillStyle = '#5b4a2a';
  g.beginPath();
  g.arc(0, 0.32, 0.12, 0, 7);
  g.fill();
}

function drawCursor(g, pointer, game, radius) {
  if (game.device === 'touch') return;
  g.strokeStyle = '#fff';
  g.lineWidth = 0.025;
  g.beginPath();
  g.arc(pointer.x, pointer.y, radius, 0, 7);
  g.moveTo(pointer.x - radius * 1.6, pointer.y);
  g.lineTo(pointer.x + radius * 1.6, pointer.y);
  g.moveTo(pointer.x, pointer.y - radius * 1.6);
  g.lineTo(pointer.x, pointer.y + radius * 1.6);
  g.stroke();
}
