// Vale: how the page looks, sounds and reads the controls. The rules are in src/game.blood.
const GAME = {
  title: 'Vale',
  theme: 0,
  tools: [
    { name: '1 Mão' }, { name: '2 Cavar' }, { name: '3 Pedra' }, { name: '4 Pedregulho' }, { name: '5 Tronco' },
    { name: 'Comporta (G)', action: 1 }, { name: 'Chuva (C)', action: 2 }, { name: 'Ralo (X)', action: 4 },
  ],
  keys: { KeyG: 1, Space: 1, KeyC: 2, KeyX: 4 },
  hints: {
    mouse: 'Clique na comporta ou aperte G · 2 cava · 3 constrói · botão direito apaga · C chuva · X ralo · R recomeça',
    pad: 'Analógico: cursor · A comporta · B chuva · X ralo · RT usa · LT apaga · LB/RB ferramenta · Y recomeça · Menu pausa',
    touch: 'Toque na comporta · escolha uma ferramenta e arraste',
  },
  pad(pad, fresh, pointer, dt) {
    pointer.x = Math.min(15.9, Math.max(0.1, pointer.x + (pad.lx + pad.rx) * dt * 6));
    pointer.y = Math.min(8.9, Math.max(0.1, pointer.y + (pad.ly + pad.ry) * dt * 6));
  },
  hud(state) {
    const basin = Math.round(state.hud[16] * 100);
    return `Bacia: ${basin}%<div class="bar"><i style="transform:scaleX(${state.hud[16]})"></i></div>`
      + `<small>${Math.round(state.hud[0]).toLocaleString('pt-BR')} gotas · rodas: ${Math.floor(state.hud[18])} voltas</small>`;
  },
  banner(state, game) {
    // The message of the full basin stays four seconds.
    if (state.hud[19] < 0.5) return '';
    game.memory.won ??= state.hud[6];
    if (state.hud[6] - game.memory.won > 4) return '';
    return 'A bacia encheu! O moinho está aceso.';
  },
  sound(sound, state) {
    sound.ambient(Math.sqrt(state.hud[3]) * 0.09, state.hud[4] * 0.00002, Math.min(0.12, state.hud[20] * 0.05), 190);
    if (state.hud[4] > 350) sound.burst('splash', 700 + Math.random() * 500, state.hud[4] * 0.00012, 0.3, 1, 0.16);
    for (let i = 0; i < state.events.length; i += 3) {
      const [kind, strength] = state.events.slice(i, i + 2);
      if (kind === 2) sound.tone('knock', 150, 60, Math.min(0.3, strength * 0.05), 0.16, 'triangle');
      else if (kind === 3) sound.burst('plop', 260, 0.3, 0.2);
      else if (kind === 4) sound.tone('creak', 95 + Math.random() * 30, 70, 0.06, 0.18, 'sawtooth', 0.14);
      else if (kind === 5) sound.burst('build', 180, 0.2, 0.14, 2, 0.11);
      else if (kind === 6) sound.burst('dig', 900, 0.18, 0.12, 0.8, 0.1);
      else if (kind === 7) [523, 659, 784, 1046].forEach((f, k) => setTimeout(() => sound.tone(`win${k}`, f, f, 0.18, 0.7, 'triangle'), k * 140));
    }
  },
  decorate(g, state, time, game, pointer) {
    const glow = Math.min(1, state.hud[20] * 0.9);
    drawSupplies(g, state, time);
    // Gate frame.
    g.fillStyle = '#4a2f1c';
    for (const x of [5.08, 5.5]) g.fillRect(x - 0.05, 6.3, 0.1, 2.7);
    g.fillRect(5.0, 8.86, 0.6, 0.14);
    g.strokeStyle = '#b9b2a4';
    g.lineWidth = 0.022;
    const lift = state.hud[17] * 1.15;
    g.beginPath();
    g.moveTo(5.3, 8.9);
    g.lineTo(5.3, 8.14 + lift);
    g.stroke();
    // The mill whose windows light up with the wheels.
    const house = (x, y, s) => {
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      g.fillStyle = '#5c4436';
      g.fillRect(-0.5, 0, 1, 0.7);
      g.fillStyle = '#8a3b2c';
      g.beginPath();
      g.moveTo(-0.65, 0.68);
      g.lineTo(0, 1.18);
      g.lineTo(0.65, 0.68);
      g.fill();
      g.fillRect(0.22, 0.85, 0.14, 0.32);
      g.shadowColor = '#ffc45a';
      g.shadowBlur = 40 * glow;
      g.fillStyle = `rgb(${50 + glow * 205} ${44 + glow * 170} ${60 + glow * 40})`;
      g.fillRect(-0.34, 0.24, 0.22, 0.24);
      g.fillRect(0.12, 0.24, 0.22, 0.24);
      g.restore();
    };
    house(14.6, 4.0, 0.85);
    house(7.3, 0.3, 0.6);
    // The mark to reach in the basin.
    g.strokeStyle = '#fff8';
    g.setLineDash([0.12, 0.1]);
    g.beginPath();
    g.moveTo(0.3, 1.08);
    g.lineTo(6.2, 1.08);
    g.stroke();
    g.setLineDash([]);
    // Wheel hubs, and the sail of the boat.
    for (let i = 0; i < state.bodyCount; i++) {
      const [kind, x, y, a, mode] = state.bodies.subarray(i * 8, i * 8 + 5);
      if (mode === 3) continue;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      if (kind === 2) {
        g.fillStyle = '#2b2a30';
        g.beginPath();
        g.arc(0, 0, 0.13, 0, 7);
        g.fill();
        g.fillStyle = '#c9a45c';
        g.beginPath();
        g.arc(0, 0, 0.05, 0, 7);
        g.fill();
      } else if (kind === 4) {
        const hull = g.createLinearGradient(0, 0.18, 0, -0.14);
        hull.addColorStop(0, '#b5703a');
        hull.addColorStop(1, '#4f2a14');
        g.fillStyle = hull;
        g.beginPath();
        g.moveTo(-0.62, 0.21);
        g.lineTo(0.66, 0.23);
        g.quadraticCurveTo(0.56, -0.1, 0.34, -0.13);
        g.lineTo(-0.38, -0.13);
        g.quadraticCurveTo(-0.58, -0.07, -0.62, 0.21);
        g.fill();
        g.fillStyle = '#efe2c4';
        g.fillRect(-0.6, 0.13, 1.23, 0.05);
        g.fillStyle = '#f4ecd8';
        g.beginPath();
        g.moveTo(0.03, 0.05);
        g.quadraticCurveTo(0.46, 0.22, 0.34, 0.3);
        g.lineTo(0.03, 0.72);
        g.fill();
        g.fillStyle = '#c4402f';
        g.fillRect(-0.24, 0.62, 0.27, 0.11);
        g.strokeStyle = '#3c2616';
        g.lineWidth = 0.035;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, 0.75);
        g.stroke();
      }
      g.restore();
    }
    drawCursor(g, pointer, game, game.tool === 1 || game.tool === 2 ? game.brush : 0.1);
    if (state.hud[17] < 0.05 && state.hud[6] > 1) {
      // Where to click first.
      const beat = 0.5 + 0.5 * Math.sin(time * 4);
      g.strokeStyle = `rgb(255 220 130 / ${0.4 + 0.5 * beat})`;
      g.lineWidth = 0.05;
      g.beginPath();
      g.arc(5.3, 7.2, 0.42 + beat * 0.1, 0, 7);
      g.stroke();
    }
  },
};

// The spring spout that refills the lake, the rain cloud and the drain grate of the basin.
function drawSupplies(g, state, time) {
  g.fillStyle = '#7b7468';
  g.fillRect(0.2, 8.42, 0.3, 0.2);
  g.fillStyle = '#4a453e';
  g.fillRect(0.42, 8.4, 0.12, 0.24);
  if (state.hud[21] > 0) {
    g.fillStyle = '#9fe4ff';
    g.beginPath();
    g.arc(0.55, 8.46, 0.07 + 0.015 * Math.sin(time * 20), 0, 7);
    g.fill();
  }
  const rain = state.hud[22] > 0.5;
  const tone = rain ? '91 100 128' : '232 222 236';
  for (const [x, y, r] of [[1.3, 8.82, 0.3], [1.9, 8.92, 0.42], [2.6, 8.84, 0.38], [3.2, 8.95, 0.45], [3.9, 8.84, 0.33], [4.35, 8.8, 0.22]]) {
    const puff = g.createRadialGradient(x, y + r * 0.3, 0, x, y, r * 1.25);
    puff.addColorStop(0.35, `rgb(${tone} / ${rain ? 0.95 : 0.5})`);
    puff.addColorStop(1, `rgb(${tone} / 0)`);
    g.fillStyle = puff;
    g.beginPath();
    g.arc(x, y + Math.sin(time + x) * 0.02, r * 1.25, 0, 7);
    g.fill();
  }
  g.fillStyle = state.hud[23] > 0.5 ? '#0b0d12' : '#6c737c';
  g.fillRect(1.5, 0.49, 0.8, 0.09);
  g.strokeStyle = '#2b2f36';
  g.lineWidth = 0.025;
  g.beginPath();
  for (let x = 1.58; x < 2.3; x += 0.11) {
    g.moveTo(x, 0.49);
    g.lineTo(x, 0.58);
  }
  g.stroke();
}

function drawCursor(g, pointer, game, radius) {
  if (game.device === 'touch') return;
  g.strokeStyle = '#fff';
  g.lineWidth = 0.025;
  g.beginPath();
  g.arc(pointer.x, pointer.y, radius, 0, 7);
  g.stroke();
}
