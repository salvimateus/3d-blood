// The page: it starts the simulation, forwards input, draws what Blood returns and keeps the small interface.
/* global WASM, WORKER, createHost, createRenderer, createInput, createSound */

const STAGES = ['Aula 1: madeira e vidro', 'Aula 2: gelatina e correntes', 'A Fortaleza Monstro', 'Modo livre'];
const SHOTS = [
  ['Bolota', 'arrancada'], ['Panela', 'mergulho'], ['Vagem', 'divide em três'], ['Rojão', 'explode'],
  ['Gelê', 'gruda e pula'], ['Sino', 'onda de choque'],
];
const HINTS = {
  mouse: 'Arraste para puxar e solte. Roda: profundidade (arrastando) ou zoom. Clique no ar: habilidade. Botão direito: câmera.',
  touch: 'Arraste para puxar e solte. Toque no ar: habilidade. Dois dedos: câmera.',
  keyboard: 'Setas miram, Q/E profundidade, Espaço atira e usa habilidade. 1-6 escolhe, R reinicia, V replay.',
  gamepad: 'Analógico esquerdo mira, RT força, solte ou A atira. A no ar: habilidade. X troca, Y reinicia, B replay, Menu pausa.',
};

const $ = (id) => document.getElementById(id);
const canvas = $('view');

function fail(message) {
  $('loading').textContent = message;
  $('loading').hidden = false;
}

function main() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não tem WebGL2, necessário para este jogo.');
  const renderer = createRenderer(gl);
  const sound = createSound();
  const query = new URLSearchParams(location.search);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let level = query.has('level') ? Number(query.get('level')) : 0;
  let method = 0;
  let restart = false;
  let paused = false;
  let busy = false;
  let ready = false;
  let hud = null;
  let view = null;
  let fresh = false;
  let held = 0;
  let previous = performance.now();
  let card = '';
  let stretch = 0;
  let stretched = 0;
  let send;
  const frames = [];
  const costs = [];

  const input = createInput(canvas, {
    state: () => ({ state: hud ? hud[1] : 0 }),
    gesture: () => sound.start(),
    device: (name) => { $('hint').textContent = HINTS[name]; },
    connected: (on) => toast(on ? 'Controle conectado' : 'Controle desconectado'),
    restart: () => reset(),
    replay: () => send({ type: 'replay' }),
    mute: () => toggleSound(),
    pause: () => setPaused(!paused),
    back: () => setPaused(false),
    // While a panel is open the controller moves its focus.
    menu(move, accept) {
      const panel = !$('menu').hidden ? $('menu') : !$('card').hidden ? $('card') : null;
      if (!panel) return false;
      const items = [...panel.querySelectorAll('button')];
      let at = items.indexOf(document.activeElement);
      if (move) items[(at + move + items.length) % items.length].focus();
      else if (at < 0) items[0].focus();
      else if (accept) items[at].click();
      return true;
    },
  });
  $('hint').textContent = HINTS[input.device()];

  let toastTimer = 0;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2500);
  }
  function setPaused(value) {
    paused = value;
    $('menu').hidden = !value;
    if (value) $('menu').querySelector('button').focus();
    else canvas.focus();
  }
  function reset() {
    restart = true;
    input.reset();
    card = '';
    $('card').hidden = true;
    setPaused(false);
  }
  function load(next) {
    if (next !== level) {
      $('loading').textContent = 'Empilhando a fase...';
      $('loading').hidden = false;
    }
    level = next;
    reset();
  }
  function toggleSound() {
    sound.setMuted(!sound.muted());
    $('mute').setAttribute('aria-pressed', String(sound.muted()));
    $('mute').textContent = sound.muted() ? 'Som desligado' : 'Som ligado';
  }

  STAGES.forEach((name, i) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.dataset.level = i;
    button.addEventListener('click', () => load(i));
    $('stages').append(button);
  });
  $('open').addEventListener('click', () => setPaused(true));
  $('continue').addEventListener('click', () => setPaused(false));
  $('mute').addEventListener('click', () => { sound.start(); toggleSound(); });
  $('restart').addEventListener('click', reset);
  $('replay').addEventListener('click', () => send({ type: 'replay' }));
  $('again').addEventListener('click', reset);
  $('watch').addEventListener('click', () => { $('card').hidden = true; send({ type: 'replay' }); });
  $('next').addEventListener('click', () => load((level + 1) % STAGES.length));
  $('compare').addEventListener('click', () => {
    method = method === 0 ? 2 : 0;
    $('compare').setAttribute('aria-pressed', String(method === 2));
    reset();
    toast(method === 2 ? 'Método comum (só penalidade): veja a fortaleza ceder' : 'AVBD: a fortaleza fica de pé');
  });

  function receive(message) {
    if (message.type === 'ready') {
      renderer.setMeshes(message.meshes);
      ready = true;
      return;
    }
    busy = false;
    view = message;
    fresh = true;
    hud = message.hud;
    if (hud[0] === level) $('loading').hidden = true;
    renderer.upload(message);
    costs.push([message.ms, hud[14], hud[11]]);
    if (costs.length > 1200) costs.shift();
    for (let i = 0; i < message.events.length; i += 4) {
      const [kind, strength, material, pan] = message.events.slice(i, i + 4);
      sound.play(kind, strength, material, pan);
      if (kind === 3) input.rumble(1, 1, 450);
      else if (kind === 4) input.rumble(0.7 * strength, 0.5, 180);
      else if (kind === 10) input.rumble(0.9, 0.6, 300);
      else if ((kind === 1 || kind === 2) && strength > 0.3) input.rumble(strength * 0.8, strength * 0.4, 90);
      if (kind === 7) card = 'win';
      if (kind === 8) card = 'lose';
      if (kind === 7 || kind === 8) setTimeout(showCard, kind === 7 ? 3500 : 800);
    }
    updateHud();
  }

  function showCard() {
    if (!card || !hud || hud[1] < 2) return;
    $('card').hidden = false;
    $('card-title').textContent = card === 'win' ? (level === 2 ? 'Fortaleza abaixo!' : 'Demolição completa!') : 'Acabaram os bichos';
    const stars = card === 'win' ? hud[8] : 0;
    $('stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    $('stars').setAttribute('aria-label', `${stars} de 3 estrelas`);
    $('card-score').textContent = `${hud[6].toFixed(1)} t demolidas · R$ ${Math.round(hud[7]).toLocaleString('pt-BR')}`;
    $('next').hidden = card !== 'win';
    $(card === 'win' ? 'next' : 'again').focus();
  }

  const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  function updateHud() {
    set('stage', STAGES[hud[0]]);
    set('targets', `${hud[5] - hud[4]}/${hud[5]}`);
    set('tons', `${hud[6].toFixed(1)} t`);
    set('money', `R$ ${Math.round(hud[7]).toLocaleString('pt-BR')}`);
    const kind = hud[3];
    if (hud[1] === 1 && SHOTS[hud[21]]) set('shot', hud[13] ? `${SHOTS[hud[21]][0]}: ative ${SHOTS[hud[21]][1]}!` : SHOTS[hud[21]][0]);
    else set('shot', kind >= 0 ? `${SHOTS[kind][0]} (${SHOTS[kind][1]})${hud[2] >= 0 ? ` · restam ${hud[2]}` : ''}` : 'Sem bichos');
    // The hints leave the field free after the first shot.
    $('hint').hidden = hud[20] > 0;
    $('replaying').hidden = view.replay === undefined;
    $('replay').disabled = !(view.canReplay || view.replay !== undefined);
    $('slow').hidden = hud[12] !== 0.35 || view.replay !== undefined;
    for (const b of $('stages').children) b.setAttribute('aria-current', String(Number(b.dataset.level) === hud[0]));
  }

  const bytes = null;
  function inline() {
    const handle = createHost((data) => queueMicrotask(() => receive(data)));
    send = (message) => handle(message);
    window.slingThread = 'page';
  }
  try {
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = (event) => receive(event.data);
    worker.onerror = (event) => {
      console.error(event.message);
      fail('A simulação parou por um erro. Recarregue a página.');
    };
    send = (message) => worker.postMessage(message);
    window.slingThread = 'worker';
  } catch {
    inline();
  }
  send({ type: 'init', level, method, bytes });

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(2, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(2, Math.round(canvas.clientHeight * ratio));
    if (canvas.width === width && canvas.height === height && resized) return;
    canvas.width = width;
    canvas.height = height;
    renderer.resize(width, height);
    resized = true;
    fresh = true;
  }
  let resized = false;

  const values = new Float32Array(18);
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - previous) / 1000, 0.1);
    previous = now;
    frames.push(dt);
    if (frames.length > 1200) frames.shift();
    resize();
    held = Math.min(held + dt, 0.05);
    if (ready && !busy && !document.hidden) {
      input.take(values, paused ? 0 : held, now / 1000);
      values[13] = restart ? 1 : 0;
      values[14] = level + 1;
      values[15] = method;
      values[16] = canvas.width / canvas.height;
      values[17] = reduced.matches ? 1 : 0;
      if (paused) {
        for (const i of [4, 5, 6, 7, 11]) values[i] = 0;
      }
      restart = false;
      held = 0;
      busy = true;
      send({ type: 'frame', input: values.slice() });
    }
    // The creak of the band while it stretches.
    const aim = input.aim();
    const power = aim.active && hud?.[1] === 0 ? Math.min(Math.hypot(aim.px, aim.py), 1) : 0;
    stretched -= dt;
    if (Math.abs(power - stretch) > 0.05 && stretched <= 0) {
      if (power > stretch) sound.play(5, power, 0, 0);
      stretch = power;
      stretched = 0.07;
    }
    if (fresh && view && renderer.ready()) {
      renderer.draw(view);
      fresh = false;
    }
  }
  requestAnimationFrame(frame);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail('A placa de vídeo reiniciou. Recarregue a página.');
  });

  // For the scripted checks.
  window.sling = {
    hud: () => hud && Array.from(hud),
    stats: () => ({ frames: frames.slice(), costs: costs.slice(), thread: window.slingThread }),
    counts: () => view && Array.from(view.counts),
    camera: () => view && Array.from(view.camera),
    renderer: () => gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
  };
}

try {
  main();
} catch (error) {
  console.error(error);
  fail(`Não foi possível iniciar o jogo: ${error.message}`);
}
