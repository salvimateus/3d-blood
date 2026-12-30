// Fogo: the palette, the cards, the sounds and the sparks. The rules are in src/game.blood.
// Each entry: number for the rules, name, one line about what it does.
const ITEMS = {
  Ferramentas: [
    [50, 'Fósforo', 'Fósforo: acende o que der. Segure para esquentar mais.'],
    [51, 'Mangueira', 'Mangueira: clique no fogo, o bico vai até perto. Arraste para mirar.'],
    [40, 'Balde', 'Balde: despeja muita água de uma vez.'],
    [41, 'Espuma', 'Espuma: boia na gasolina e abafa o vapor que queima.'],
    [42, 'CO2', 'CO2: empurra o oxigênio para longe e esfria um pouco.'],
    [43, 'Areia', 'Areia: cobre e sufoca; não ferve e não queima.'],
    [44, 'Manta', 'Manta antifogo: cai sobre as chamas e corta o ar.'],
    [52, 'Porta', 'Porta ou janela: clique abre e fecha. Sem ar, o fogo morre.'],
    [53, 'Machado', 'Machado: quebra peças, o tanque do telhado também.'],
    [54, 'Mão', 'Mão: arrasta peças soltas.'],
  ],
  Queimam: [
    [1, 'Palha', 'Palha seca: acende a 220 °C e some num instante.'],
    [2, 'Algodão', 'Algodão: acende fácil e queima rápido.'],
    [3, 'Papel', 'Papel: acende a 233 °C e vira cinza.'],
    [30, 'Gasolina', 'Gasolina: solta vapor mesmo fria; boia na água.'],
    [31, 'Álcool', 'Álcool: chama azulada, escorre e queima na superfície.'],
    [19, 'Botijão', 'Botijão: esquentado, solta um jato de chama e depois explode.'],
    [20, 'Pólvora', 'Pólvora: risque um rastro; queima até sem ar.'],
    [21, 'Foguete', 'Foguete: sobe e estoura quando o fogo chega.'],
  ],
  Devagar: [
    [4, 'Madeira', 'Madeira dura: demora a pegar, deixa carvão que isola.'],
    [5, 'Molhada', 'Madeira molhada: primeiro seca, só depois queima.'],
    [6, 'Carvão', 'Carvão: difícil de acender, brasa por muito tempo.'],
    [7, 'Pneu', 'Pneu: queima devagar, com fumaça preta.'],
    [8, 'Vela', 'Vela: a cera derrete, pinga e a poça também queima.'],
    [9, 'Plástico', 'Plástico: amolece, pinga gotas em chamas, fumaça densa.'],
    [10, 'Corda', 'Corda: queima e solta o peso que segura.'],
  ],
  'Não queimam': [
    [11, 'Pedra', 'Pedra: não queima e guarda calor.'],
    [12, 'Tijolo', 'Tijolo: não queima, protege o que está atrás.'],
    [13, 'Vidro', 'Vidro: trinca com mudança brusca de temperatura.'],
    [14, 'Aço', 'Aço: fica em brasa, leva o calor ao outro lado e cede.'],
    [15, 'Cobre', 'Cobre: conduz calor e pinta a chama de verde.'],
    [16, 'Sais', 'Sais: pintam a chama de laranja.'],
    [17, 'Gelo', 'Gelo: derrete em água e apaga.'],
  ],
};
const CARDS = new Map(Object.values(ITEMS).flat().map(([id, , card]) => [id, card]));

const GAME = {
  title: 'Fogo',
  theme: 4,
  themes: [4, 5],
  level: 0,
  selected: 50,
  tools: [{ name: 'Modo livre', action: 8 }, { name: 'Queimar tudo', action: 4 }, { name: 'Fogão (F)', action: 2 }, { name: 'Laboratório', action: 0, run: true }],
  keys: { KeyB: 4, KeyF: 2 },
  bumpers: false,
  hints: {
    mouse: 'Escolha na paleta e clique na cena · A/D vento · B queima tudo · F fogão · R recomeça',
    pad: 'Analógico: cursor · RT usa · LB/RB troca o item · analógico direito: vento · Y recomeça',
    touch: 'Toque num item da paleta e depois na cena',
  },
  input(input, game) {
    input[16] = GAME.selected;
    // Keys or the right stick make the wind; the left stick is the cursor of the controller.
    input[6] = game.device === 'pad' ? input[8] : input[6];
  },
  pad(pad, fresh, pointer, dt) {
    pointer.x = Math.min(15.9, Math.max(0.1, pointer.x + pad.lx * dt * 6));
    pointer.y = Math.min(8.9, Math.max(0.1, pointer.y + pad.ly * dt * 6));
    const ids = [...CARDS.keys()];
    const step = (fresh & 32 ? 1 : 0) - (fresh & 16 ? 1 : 0);
    if (step) pick(ids[(ids.indexOf(GAME.selected) + step + ids.length) % ids.length]);
  },
  hud(state) {
    const saved = Math.round(state.hud[16] * 100);
    const house = state.hud[21] < 0.5
      ? `Casa salva: ${saved}%<div class="bar"><i style="transform:scaleX(${state.hud[16]})"></i></div>`
      : 'Bancada de testes';
    return `${house}<small>${CARDS.get(GAME.selected)}</small>`
      + `<small>fogo ${state.hud[17] > 0.01 ? Math.min(100, Math.round(state.hud[17] * 80)) : 0}${Math.abs(state.hud[19]) > 0.15 ? ` · vento ${state.hud[19] > 0 ? '→' : '←'}` : ''}${state.hud[20] > 0.5 ? ' · fogão aceso' : ''}</small>`;
  },
  banner(state, game) {
    if (state.hud[21] > 0.5) return '';
    const time = state.hud[6];
    if (state.hud[40] < 0.5) {
      const which = Math.round(state.hud[39]);
      if (!which && time < 3) return 'Salve a casa! Fique de olho.';
      if (which && time < 9) return ['', 'O fogão pegou fogo!', 'A vela caiu!', 'A tomada faiscou no quarto!', 'Brasa da lareira no sofá!'][which] + ' Apague.';
    }
    if (state.hud[18] < 0.5) return '';
    game.memory.over ??= time;
    if (time - game.memory.over > 6) return '';
    return `O fogo apagou. Você salvou ${Math.round(state.hud[16] * 100)}% da casa.`;
  },
  sound(sound, state, game) {
    const fire = state.hud[17];
    const boiled = state.hud[27] - (game.memory.boiled ?? 0);
    game.memory.boiled = state.hud[27];
    sound.ambient(Math.min(0.2, Math.sqrt(fire) * 0.13), Math.min(0.14, boiled * 0.01 + state.hud[31] * 0.00004), Math.min(0.2, Math.sqrt(fire) * 0.1), 110);
    if (fire > 0.02 && Math.random() < Math.min(0.5, fire * 0.5)) sound.burst('crackle', 1500 + Math.random() * 3000, 0.06 + Math.random() * 0.18, 0.03 + Math.random() * 0.05, 1.5, 0.04);
    if (boiled > 2) sound.burst('steam', 5200, Math.min(0.3, boiled * 0.02), 0.4, 0.5, 0.15);
    for (let i = 0; i < state.events.length; i += 3) {
      const [kind, strength] = state.events.slice(i, i + 2);
      if (kind === 1) sound.tone('fall', 130, 45, Math.min(0.3, 0.05 + strength * 0.02), 0.3, 'triangle', 0.12);
      else if (kind === 2 && strength > 2.5) sound.tone('knock', 160, 60, 0.15, 0.14, 'triangle');
      else if (kind === 14) sound.burst('crumble', 700, 0.16, 0.2, 1, 0.1);
      else if (kind === 8 || kind === 10) sound.burst('boom', 90, 0.6, 0.9, 0.7, 0.1);
      else if (kind === 9) sound.tone('glass', 3200, 1400, 0.16, 0.25, 'square');
      else if (kind === 11) sound.burst('strike', 3800, 0.3, 0.25, 0.8, 0.1);
      else if (kind === 12) sound.tone('door', 190, 120, 0.2, 0.25, 'sawtooth');
      else if (kind === 13) sound.burst('axe', 380, 0.4, 0.2, 1.5, 0.15);
    }
  },
  decorate(g, state, time, game, pointer) {
    if (state.hud[21] > 0.5) drawLabels(g);
    drawSparks(g, state, game);
    // The palette steps aside when the pointer is away from it, so that the floor stays in view.
    const palette = document.getElementById('palette');
    palette.classList.toggle('away', game.device !== 'touch' && pointer.y > 1.5);
    if (game.device !== 'touch') {
      g.strokeStyle = 'rgb(255 236 200 / 0.85)';
      g.lineWidth = 0.022;
      g.beginPath();
      g.arc(pointer.x, pointer.y, GAME.selected === 42 ? 0.62 : GAME.selected === 53 ? 0.22 : 0.1, 0, 7);
      g.stroke();
    }
    if (state.hud[21] < 0.5) {
      drawLamps(g);
      // The hose comes in by the front door; its nozzle goes where the jet is wanted.
      const used = state.hud[37] > 0;
      const nx = used && GAME.selected === 51 ? state.hud[37] : 1.6;
      const ny = used && GAME.selected === 51 ? state.hud[38] : 0.75;
      g.strokeStyle = '#8e2f24';
      g.lineWidth = 0.085;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, 0.55);
      g.bezierCurveTo(1.2, 0.5, 1.8, 0.62, 2.5, 0.6);
      if (nx > 2.5) g.bezierCurveTo(3.4, 0.55, nx - 0.3, Math.max(0.55, ny - 1.1), nx, ny);
      else g.lineTo(nx, ny);
      g.stroke();
      g.save();
      g.translate(nx, ny);
      g.rotate(Math.atan2(pointer.y - ny, pointer.x - nx));
      g.fillStyle = '#6b231b';
      g.fillRect(-0.16, -0.075, 0.24, 0.15);
      g.fillStyle = '#d8ad52';
      g.fillRect(0.08, -0.055, 0.14, 0.11);
      g.restore();
      g.fillStyle = state.hud[20] > 0.5 ? '#ffb24a' : '#8b929a';
      g.beginPath();
      g.arc(5.62, 0.98, 0.07, 0, 7);
      g.fill();
    }
  },
};

// A label under each sample of the laboratory, in the order of the shelves.
const SAMPLES = ['Palha', 'Algodão', 'Papel', 'Madeira', 'Molhada', 'Carvão', 'Pneu', 'Vela', 'Plástico', 'Pedra', 'Tijolo', 'Vidro', 'Sais', 'Gelo', 'Botijão', 'Foguete', 'Cobre', 'Aço'];
function drawLabels(g) {
  g.save();
  g.scale(1, -1);
  g.font = '600 0.17px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#f4efe6';
  SAMPLES.forEach((name, k) => {
    const col = k % 6;
    const x = col < 3 ? 1.5 + col * 2.2 : 9.4 + (col - 3) * 2.2;
    g.fillText(name, x, -(4.08 + Math.floor(k / 6) * 1.4));
  });
  g.fillText('Bancada: pegue um item na paleta e teste aqui', 8, -1.3);
  g.restore();
}

// Lamp shades under the ceilings.
function drawLamps(g) {
  for (const [x, y] of [[4.4, 3.02], [10.6, 3.02], [4.2, 5.56], [10.6, 5.56]]) {
    g.strokeStyle = '#2a2118';
    g.lineWidth = 0.02;
    g.beginPath();
    g.moveTo(x, y + 0.06);
    g.lineTo(x, y - 0.06);
    g.stroke();
    g.fillStyle = '#3d5a4a';
    g.beginPath();
    g.moveTo(x - 0.17, y - 0.19);
    g.lineTo(x - 0.07, y - 0.06);
    g.lineTo(x + 0.07, y - 0.06);
    g.lineTo(x + 0.17, y - 0.19);
    g.fill();
    g.fillStyle = 'rgb(255 228 170)';
    g.beginPath();
    g.ellipse(x, y - 0.2, 0.09, 0.035, 0, 0, 7);
    g.fill();
  }
}

// Sparks and embers born where the fuel burns, carried up by the hot air.
function drawSparks(g, state, game) {
  const sparks = (game.memory.sparks ??= []);
  const { gasA } = state;
  if (gasA && state !== game.memory.last) {
    game.memory.last = state;
    const { gridW, gridH, h } = game.meta;
    for (let k = 0; k < 260 && sparks.length < 320; k++) {
      const c = Math.floor(Math.random() * gridW * gridH);
      if (gasA[c * 4 + 3] > 0.08 && gasA[c * 4] > 650 && Math.random() < 0.3) {
        sparks.push({ x: ((c % gridW) - 0.5) * h, y: (Math.floor(c / gridW) - 0.5) * h, vx: (Math.random() - 0.5) * 0.7, vy: 0.5 + Math.random(), life: 0.6 + Math.random() * 1.6 });
      }
    }
    for (let i = 0; i < state.events.length; i += 3) {
      const [kind, strength, x] = state.events.slice(i, i + 3);
      if (kind !== 10) continue;
      const hue = Math.floor(Math.random() * 360);
      for (let k = 0; k < 120; k++) {
        const a = Math.random() * 6.283;
        const speed = 1 + Math.random() * 2.4;
        sparks.push({ x, y: strength, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 0.8 + Math.random(), hue });
      }
    }
  }
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    const dt = 1 / 60;
    s.life -= dt;
    if (s.life <= 0) {
      sparks.splice(i, 1);
      continue;
    }
    s.vx += (Math.random() - 0.5) * 0.25 + state.hud[19] * 0.008;
    s.vy += s.hue === undefined ? 0.012 : -0.035;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    g.strokeStyle = s.hue === undefined ? `rgb(255 ${130 + Math.floor(s.life * 60)} 40 / ${Math.min(1, s.life)})` : `hsl(${s.hue} 100% 65% / ${Math.min(1, s.life)})`;
    g.lineWidth = s.hue === undefined ? 0.022 : 0.04;
    g.beginPath();
    g.moveTo(s.x, s.y);
    g.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}

// The palette: one row of groups, one row of the chosen group.
function pick(id) {
  GAME.selected = id;
  const group = Object.keys(ITEMS).find((name) => ITEMS[name].some(([item]) => item === id));
  showGroup(group);
}
function showGroup(group) {
  const row = document.getElementById('row');
  row.replaceChildren(...ITEMS[group].map(([id, name, card]) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = name;
    b.title = card;
    b.setAttribute('aria-pressed', id === GAME.selected);
    b.addEventListener('click', () => pick(id));
    return b;
  }));
  for (const b of document.getElementById('groups').children) b.setAttribute('aria-pressed', b.textContent === group);
}
{
  const style = document.createElement('style');
  style.textContent = `
    #palette { position: absolute; left: 0; right: 0; bottom: 0.4rem; display: grid; gap: 0.25rem; justify-items: center; font-size: clamp(0.6rem, 1.15cqw, 0.875rem); pointer-events: none; }
    #palette div { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.25em; }
    #palette button { pointer-events: auto; min-height: 2.3em; }
    #groups button { min-height: 1.9em; padding-block: 0.2em; opacity: 0.9; }
    #row { transition: opacity 200ms, transform 200ms; }
    .away #row { opacity: 0; transform: translateY(60%); visibility: hidden; }
    .away #groups { opacity: 0.55; }`;
  document.head.append(style);
  const palette = document.createElement('nav');
  palette.id = 'palette';
  palette.setAttribute('aria-label', 'Paleta');
  palette.innerHTML = '<div id="row"></div><div id="groups"></div>';
  document.getElementById('stage').append(palette);
  for (const name of Object.keys(ITEMS)) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = name;
    b.addEventListener('click', () => pick(ITEMS[name][0][0]));
    document.getElementById('groups').append(b);
  }
  showGroup('Ferramentas');
}
