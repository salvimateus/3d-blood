// Areia: look, sound and controls. The rules are in src/game.blood.
const CANDY_COLORS = ['#e81f38', '#ffc414', '#1a8cf2'];
const CANDY_NAMES = ['vermelho', 'amarelo', 'azul'];

const GAME = {
  title: 'Areia',
  theme: 2,
  tools: [{ name: '1 Escavadeira' }, { name: '2 Areia' }, { name: '3 Doces' }, { name: 'Garra (espaço)', action: 1 }, { name: 'Calha (F)', action: 4 }],
  keys: { Space: 1, KeyF: 4 },
  // No bumper use here.
  bumpers: false,
  hints: {
    mouse: 'O mouse leva a garra · clique abre e fecha · A/D anda · F muda a calha · R recomeça',
    pad: 'Dir.: garra · RT ou A abre e fecha · Esq.: anda · X calha · Y recomeça',
    touch: 'Arraste a garra · toque abre e fecha · Calha muda o pote',
  },
  pad(pad, fresh, pointer, dt, game) {
    pointer.x = Math.min(15.9, Math.max(0.1, pointer.x + pad.rx * dt * 5));
    pointer.y = Math.min(8.9, Math.max(0.1, pointer.y + pad.ry * dt * 5));
  },
  hud(state) {
    const bin = state.hud[18];
    return `Doces certos: ${state.hud[16]}<div class="bar"><i style="transform:scaleX(${Math.min(1, state.hud[16] / 20)})"></i></div>`
      + `<small>Calha no pote <b style="color:${CANDY_COLORS[bin]}">${CANDY_NAMES[bin]}</b> · errados: ${state.hud[17]}</small>`
      + `<small>${Math.round(state.hud[1]).toLocaleString('pt-BR')} grãos</small>`;
  },
  // The job is done at twenty right candies; a click or Enter closes the message and play goes on.
  banner(state, game) {
    if (state.hud[23] < 0.5 || game.memory.done) return '';
    return '20 doces certos, serviço feito! Clique ou Enter para continuar. R recomeça.';
  },
  sound(sound, state) {
    const moving = state.hud[19] ?? 0;
    sound.ambient(0, Math.min(0.1, moving * 0.00006), Math.min(0.14, moving * 0.00012), 2400);
    for (let i = 0; i < state.events.length; i += 3) {
      const [kind, strength] = state.events.slice(i, i + 2);
      if (kind === 2) sound.tone('clank', 420, 180, Math.min(0.2, strength * 0.04), 0.12, 'square');
      else if (kind === 3) sound.tone('drop', 700, 300, 0.12, 0.1);
      else if (kind === 4) sound.tone('lever', 160, 90, 0.2, 0.15, 'sawtooth');
      else if (kind === 5) sound.burst('pour', 2600, 0.12, 0.15, 0.6, 0.1);
      else if (kind === 7) sound.tone('good', 660, 990, 0.18, 0.25, 'triangle', 0.3);
    }
  },
  decorate(g, state, time, game, pointer) {
    const bodies = state.bodies;
    // Coloured bins, drawn light so the candy stays visible.
    [12.475, 13.475, 14.55].forEach((x, i) => {
      g.fillStyle = `${CANDY_COLORS[i]}30`;
      g.fillRect(x - 0.45, 0.5, 0.9, 1.25);
      g.fillStyle = CANDY_COLORS[i];
      g.fillRect(x - 0.36, 0.22, 0.72, 0.14);
    });
    g.fillStyle = 'rgb(240 190 110 / 0.14)';
    g.fillRect(8.83, 0.5, 2.84, 1.25);
    // Sieve frame and drive wheel.
    g.strokeStyle = 'rgb(60 50 46 / 0.55)';
    g.lineWidth = 0.09;
    g.beginPath();
    g.moveTo(8.85, 3.55);
    g.lineTo(11.7, 2.8);
    g.stroke();
    // Excavator paint over its capsules.
    const [cx, cy] = [bodies[1], bodies[2]];
    drawCab(g, cx, cy, time, game);
    for (const [index, length, width] of [[1, 2.75, 0.2], [2, 2.35, 0.15]]) {
      const [, x, y, a] = bodies.subarray(index * 8, index * 8 + 4);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      const paint = g.createLinearGradient(0, width / 2, 0, -width / 2);
      paint.addColorStop(0, '#ffd23c');
      paint.addColorStop(1, '#c07d08');
      g.fillStyle = paint;
      g.beginPath();
      g.roundRect(-width / 2, -width / 2, length + width, width, width / 2);
      g.fill();
      g.strokeStyle = '#3a3f49';
      g.lineWidth = 0.05;
      g.beginPath();
      g.moveTo(0.35, width * 0.9);
      g.lineTo(length * 0.62, width * 0.55);
      g.stroke();
      for (const at of [0, length]) {
        g.fillStyle = '#2d3038';
        g.beginPath();
        g.arc(at, 0, width * 0.34, 0, 7);
        g.fill();
      }
      g.restore();
    }
    // Hinge of the grab, and the candy.
    const [, hx, hy] = bodies.subarray(24, 27);
    g.fillStyle = '#2d3038';
    g.beginPath();
    g.arc(hx, hy, 0.1, 0, 7);
    g.fill();
    for (let i = 8; i < state.bodyCount; i++) {
      const [kind, x, y, a] = bodies.subarray(i * 8, i * 8 + 4);
      drawCandy(g, x, y, a, CANDY_COLORS[kind - 11]);
    }
    drawCursor(g, pointer, game, 0.09);
  },
};

// A glossy wrapped candy; the stripe shows that it rolls.
function drawCandy(g, x, y, angle, color) {
  g.save();
  g.translate(x, y);
  g.fillStyle = color;
  g.beginPath();
  g.arc(0, 0, 0.09, 0, 7);
  g.fill();
  g.rotate(angle);
  g.strokeStyle = 'rgb(255 255 255 / 0.55)';
  g.lineWidth = 0.022;
  g.beginPath();
  g.arc(-0.09, 0, 0.1, -0.7, 0.7);
  g.stroke();
  g.rotate(-angle);
  g.fillStyle = 'rgb(255 255 255 / 0.85)';
  g.beginPath();
  g.arc(-0.03, 0.035, 0.022, 0, 7);
  g.fill();
  g.restore();
}

for (const type of ['pointerdown', 'keydown']) {
  addEventListener(type, (event) => {
    const game = window.FX;
    if (game?.now?.hud[23] > 0.5 && (event.type === 'pointerdown' || event.code === 'Enter')) game.memory.done = true;
  });
}

function drawCab(g, x, y, time, game) {
  const moved = x - (game.memory.cab ?? x);
  game.memory.cab = x;
  game.memory.track = (game.memory.track ?? 0) + moved;
  g.save();
  g.translate(x, y);
  // Tracks.
  g.fillStyle = '#23262d';
  g.beginPath();
  g.roundRect(-1.1, -0.5, 2.2, 0.5, 0.25);
  g.fill();
  g.strokeStyle = '#4a505b';
  g.lineWidth = 0.05;
  for (const wheel of [-0.82, -0.3, 0.3, 0.82]) {
    g.beginPath();
    g.arc(wheel, -0.25, 0.17, 0, 7);
    g.stroke();
    const a = -game.memory.track / 0.17;
    g.beginPath();
    g.moveTo(wheel, -0.25);
    g.lineTo(wheel + Math.cos(a) * 0.16, -0.25 + Math.sin(a) * 0.16);
    g.stroke();
  }
  const paint = g.createLinearGradient(0, 0.9, 0, 0);
  paint.addColorStop(0, '#ffd848');
  paint.addColorStop(1, '#b97406');
  g.fillStyle = paint;
  g.beginPath();
  g.roundRect(-0.76, 0.02, 1.57, 0.5, 0.16);
  g.fill();
  g.beginPath();
  g.roundRect(-0.12, 0.42, 0.9, 0.5, 0.14);
  g.fill();
  g.fillStyle = '#2c4a5e';
  g.beginPath();
  g.roundRect(-0.02, 0.52, 0.55, 0.3, 0.08);
  g.fill();
  g.fillStyle = 'rgb(255 255 255 / 0.35)';
  g.fillRect(0.05, 0.56, 0.08, 0.22);
  g.fillStyle = '#3a3f49';
  g.fillRect(0.64, 0.9, 0.09, 0.28);
  g.fillStyle = 'rgb(90 80 75 / 0.35)';
  for (let k = 0; k < 3; k++) {
    const t = (time * 0.8 + k / 3) % 1;
    g.globalAlpha = 1 - t;
    g.beginPath();
    g.arc(0.7 + t * 0.3, 1.2 + t * 0.6, 0.06 + t * 0.14, 0, 7);
    g.fill();
  }
  g.restore();
}

function drawCursor(g, pointer, game, radius) {
  if (game.device === 'touch') return;
  g.strokeStyle = '#3b2414';
  g.lineWidth = 0.022;
  g.beginPath();
  g.arc(pointer.x, pointer.y, radius, 0, 7);
  g.stroke();
}
