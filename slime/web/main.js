// Starts the two workers, runs the frames and keeps the interface.
const $ = (selector) => document.querySelector(selector);
const status = $('[role="status"]');
const canvas = $('canvas');

const KINDS = ['moeda', 'dado', 'botão', 'lápis', 'pato', 'cereja', 'chave', 'xícara', 'planta', 'pilha', 'ímã', 'tinta', 'bolinha'];
const HINTS = {
  1: 'Grande demais. Cresça.',
  2: 'Uma chave. Dentro de você.',
  3: 'O ímã puxa o metal.',
  4: 'A tinta escorre pelo seu corpo.',
  5: 'A pilha acende você.',
  6: 'O portão desceu.',
  7: 'Sal queima. Passe pelo teto.',
  8: 'O ralo quer as três chaves.',
  9: 'Magro demais para o ralo. Coma.',
};
const CONTROLS = {
  keys: { move: 'WASD', jump: 'Espaço', dash: 'Shift', flat: 'C', aim: 'botão direito', spit: 'botão esquerdo', look: 'mouse', back: 'R' },
  pad: { move: 'alavanca esquerda', jump: 'A', dash: 'RT', flat: 'B', aim: 'LT', spit: 'X', look: 'alavanca direita', back: 'Y' },
  touch: { move: 'alavanca', jump: 'Saltar', dash: 'Bote', flat: 'Achatar', aim: 'segure Cuspir', spit: 'Cuspir', look: 'arraste a tela', back: 'menu' },
};

function goal(f, c) {
  if (f[36]) return 'Desceu pelo ralo. Modo livre.';
  if (f[94] > 0) return 'Escorrendo pelo ralo…';
  if (f[20] < -5) return `Toque nas coisas: elas grudam e afundam. Passe por baixo dos livros (${c.flat} ajuda).`;
  if (!f[35]) return `Uma chave atrás da grade. Cuspa (${c.aim} e ${c.spit}) no alvo da parede.`;
  if (f[32] < 3) return 'Uma chave no pote, outra na caixa com fechadura. O sal só se cruza pelo teto.';
  return 'Suba na grade do chão e escorra até o ralo.';
}

function fail(message) {
  status.hidden = false;
  status.textContent = message;
}

async function main() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const params = new URLSearchParams(location.search);
  const count = Number(params.get('n')) || (coarse ? 2400 : 4000);
  const renderer = createRenderer(canvas, SHADERS);
  if (!renderer) return fail('Este jogo precisa de WebGL2. Tente um navegador atual.');
  const bytes = () => Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
  const sim = new Worker(url);
  const mesher = new Worker(url);
  const sound = createSound();
  const menu = $('dialog');
  const mute = $('.mute');
  let restart = false;
  let checkpoint = false;
  let state = null;
  let simBusy = true;
  let mesherBusy = false;
  let snapshot = null;
  let now = performance.now();
  let painted = now;
  const debug = (window.slimeDebug = { sound, fps: 0, simMs: 0, meshMs: 0, frame: null, things: null, events: {}, auto: null, probes: [], stalks: !params.has('noeyes'), steps: 0 });

  const toggleMute = () => {
    sound.muted = !sound.muted;
    mute.setAttribute('aria-pressed', String(sound.muted));
    mute.textContent = sound.muted ? 'Som desligado' : 'Som ligado';
  };
  const toggleMenu = (what) => {
    if (what === 'mute') return toggleMute();
    if (menu.open) menu.close();
    else {
      document.exitPointerLock?.();
      input.release();
      menu.showModal();
    }
  };
  const showDevice = (device) => {
    document.body.dataset.device = device;
    const c = CONTROLS[device];
    $('.help').textContent = `Rastejar ${c.move} · Olhar ${c.look} · Saltar ${c.jump} · Bote ${c.dash} · Achatar ${c.flat} · Mirar ${c.aim} · Cuspir ${c.spit} · Voltar ${c.back}`;
  };
  const input = createInput(canvas, showDevice, () => sound.start(), toggleMenu);
  showDevice(coarse ? 'touch' : 'keys');
  mute.addEventListener('click', () => {
    sound.start();
    toggleMute();
  });
  $('.open-menu').addEventListener('click', () => toggleMenu());
  $('.resume').addEventListener('click', () => menu.close());
  $('.back').addEventListener('click', () => {
    checkpoint = true;
    menu.close();
  });
  $('.restart').addEventListener('click', () => {
    restart = true;
    menu.close();
  });
  menu.addEventListener('close', () => canvas.focus());
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail('A placa de vídeo reiniciou. Recarregue a página.');
  });

  const broke = (e) => {
    console.error(e.message);
    fail('A simulação parou. Recarregue a página.');
  };
  sim.onerror = broke;
  mesher.onerror = broke;
  let won = null;
  sim.onmessage = ({ data }) => {
    if (data.type === 'statics') {
      renderer.statics(data);
      simBusy = false;
      return;
    }
    simBusy = false;
    state = data;
    snapshot = data.snap;
    debug.frame = data.frame;
    debug.things = data.things;
    debug.simMs += (data.ms - debug.simMs) * 0.05;
    debug.steps++;
    const f = data.frame;
    for (let i = 0; i < data.events.length; i += 2) {
      const kind = data.events[i];
      const value = data.events[i + 1];
      debug.events[kind] = (debug.events[kind] ?? 0) + 1;
      sound.event(kind, value);
      if (kind === 4) input.vibrate(0.5, 0.8, 160);
      if (kind === 3 && value > 3) input.vibrate(Math.min(1, value / 10), 0.3, 110);
      if (kind === 12) input.vibrate(0.35, 0.6, 100);
      if (kind === 14) input.vibrate(0.9, 0.9, 300);
      if (kind === 15 && value > 0.5) renderer.clearTrail();
      if (kind === 10) won = performance.now();
    }
    const t = performance.now();
    renderer.paint(data.stamps, (t - painted) / 1000);
    painted = t;
    send();
    // A step that took longer than a screen frame is followed by the next one at once.
    simulate();
  };
  mesher.onmessage = ({ data }) => {
    mesherBusy = false;
    debug.meshMs += (data.ms - debug.meshMs) * 0.05;
    renderer.mesh(data);
  };
  sim.postMessage({ type: 'sim', bytes: bytes(), count });
  mesher.postMessage({ type: 'mesher', bytes: bytes(), count });
  function send() {
    if (snapshot && !mesherBusy) {
      mesherBusy = true;
      const snap = snapshot;
      snapshot = null;
      mesher.postMessage({ type: 'mesh', snap }, [snap.buffer]);
    }
  }

  // Asks the simulation for the time that has passed since the last request.
  let asked = performance.now();
  function simulate() {
    const t = performance.now();
    if (simBusy || document.hidden || t - asked < 12) return;
    const paused = menu.open;
    let values = input.read(Math.min(0.05, (t - asked) / 1000), paused);
    asked = t;
    // A scripted run replaces the input of the player.
    if (debug.auto) values = { dt: values.dt, ...debug.auto(debug.frame, debug.things) };
    values.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    values.restart = restart;
    values.checkpoint = values.checkpoint || checkpoint;
    values.stalks = debug.stalks;
    if (paused) values = { dt: 0, aspect: values.aspect, stalks: debug.stalks };
    restart = checkpoint = false;
    simBusy = true;
    sim.postMessage({ type: 'frame', input: values, probes: debug.probes.splice(0) });
  }

  const text = new Map();
  const set = (selector, value) => {
    if (text.get(selector) === value) return;
    text.set(selector, value);
    $(selector).textContent = value;
  };
  let previous = now;
  let frames = 0;
  let since = previous;

  function loop(time) {
    requestAnimationFrame(loop);
    now = time;
    const dt = Math.min(0.05, Math.max(0, (time - previous) / 1000));
    previous = time;
    if (document.hidden) return;
    simulate();
    if (!state) return;
    send();
    renderer.draw(state);
    const f = state.frame;
    const device = input.device ?? (coarse ? 'touch' : 'keys');
    set('.size', `${(f[23] * 10).toFixed(1)} cm`);
    set('.keys', `${f[32]} / 3`);
    set('.inside', String(f[33]));
    set('.next', f[34] < 0 ? '—' : KINDS[f[34]]);
    set('.goal', goal(f, CONTROLS[device]));
    const hint = f[38] > 0 ? HINTS[f[37]] : '';
    set('.hint', hint ?? '');
    $('.hint').hidden = !hint;
    $('.won').hidden = !(f[36] && won !== null && time - won < 3500);
    const reticle = $('.reticle');
    reticle.hidden = !f[31];
    if (f[31]) {
      const [x, y, z] = [f[28], f[29], f[30]];
      const w = f[3] * x + f[7] * y + f[11] * z + f[15];
      reticle.style.translate = `${(((f[0] * x + f[4] * y + f[8] * z + f[12]) / w) * 0.5 + 0.5) * canvas.clientWidth}px ${(0.5 - ((f[1] * x + f[5] * y + f[9] * z + f[13]) / w) * 0.5) * canvas.clientHeight}px`;
    }
    frames++;
    if (time - since >= 1000) {
      debug.fps = (frames * 1000) / (time - since);
      debug.simRate = (debug.steps * 1000) / (time - since);
      debug.steps = 0;
      frames = 0;
      since = time;
    }
    if (!status.hidden && status.textContent.startsWith('Preparando')) status.hidden = true;
  }
  requestAnimationFrame(loop);
}

main().catch((error) => {
  console.error(error);
  fail('Não foi possível abrir o jogo. Recarregue a página.');
});
