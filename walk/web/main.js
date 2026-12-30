// The page: it loads the module, forwards input, draws what Blood returns and keeps the small interface.
/* global WASM, createRenderer, createInput, createSound */

const NAMES = ['Exploradora robô', 'Cabra montesa', 'Aranha', 'Besouro', 'Andarilho'];
// Small drawings of each body, in one stroke colour.
const ICONS = [
  '<rect x="8" y="3" width="8" height="6" rx="2"/><path d="M12 9v3M8 12h8v5H8zM6 12l-2 6M18 12l2 6M9 17l-1 5M15 17l1 5"/>',
  '<path d="M16 8c0-4-3-6-6-5M18 8c2-3 1-5-1-6M15 8l5 3-1 3-4-2M15 10l-2 4H5l-2-2M6 14l-1 7M9 14l1 7M12 14l-1 7M14 13l2 8"/>',
  '<circle cx="12" cy="14" r="4"/><circle cx="12" cy="8" r="2.5"/><path d="M9 9L4 4 2 8M15 9l5-5 2 4M8 12l-5-2-2 4M16 12l5-2 2 4M8 15l-5 2v4M16 15l5 2v4M9 17l-3 5M15 17l3 5"/>',
  '<ellipse cx="12" cy="14" rx="5" ry="7"/><path d="M12 7v14M10 6L7 2M14 6l3-4M7 11L3 8M17 11l4-3M7 15H2M17 15h5M8 19l-4 3M16 19l4 3"/>',
  '<path d="M14 3l3 2-3 1-1 6H8l-4-1M14 3l-2-2M14 3l1-2M8 12l-4 5 2 6M10 12l1 5-2 6M12 12l5 5-1 6M13 11l6 4 1 8"/>',
];
const PAIRS = [1, 2, 4, 3, 2];
const GAITS = [['andar', 'andar', 'correr'], ['passo', 'trote', 'galope'], ['onda', 'quatro apoios', 'alternado']];
const MODES = ['', 'caiu', 'levantando'];
const HINTS = {
  mouse: 'W/S anda, A/D vira, Shift corre. Clique joga bola, botão direito larga pedra. Arraste gira a câmera.',
  keyboard: 'W/S anda, A/D vira, Shift corre, Espaço bola, E pedra, 1-5 troca, V vê por dentro, G muitos juntos.',
  touch: 'Direcional anda e vira. Toque na cena para jogar, arraste para girar a câmera.',
  gamepad: 'Analógico esquerdo anda e vira, direito gira a câmera. A bola, B pedra, X troca, LB/RB pernas, cruz: pares e velocidade.',
};

const $ = (id) => document.getElementById(id);
const canvas = $('view');

function fail(message) {
  $('loading').textContent = message;
  $('loading').hidden = false;
}

function load() {
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
    return [pointer, length];
  };
  // Views are made on demand: memory growth detaches the older ones.
  const f32 = ([p, n]) => new Float32Array(wasm.memory.buffer, p, n);
  const u32 = ([p, n]) => new Uint32Array(wasm.memory.buffer, p, n);
  return { wasm, alloc, f32, u32 };
}

function main() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não tem WebGL2, necessário para esta demonstração.');
  const renderer = createRenderer(gl);
  const sound = createSound();
  const { wasm, alloc, f32, u32 } = load();
  const query = new URLSearchParams(location.search);
  const state = { kind: query.has('kind') ? Number(query.get('kind')) : 0, leg: 1, pairs: 0, speed: 0.3, crowd: query.has('crowd'), inside: query.has('inside'), pause: false, tool: 'throw' };
  state.pairs = PAIRS[state.kind];
  let choose = 0;
  let restart = false;

  const handle = wasm.walk_new(state.kind);
  if (!handle) throw new Error('the scene did not load');
  {
    const vertices = alloc(2_600_000);
    const indices = alloc(2_000_000);
    const ranges = alloc(32);
    const floats = wasm.walk_meshes(handle, ...vertices, ...indices, ...ranges);
    if (!floats) throw new Error('the meshes did not fit');
    const table = u32(ranges).slice();
    let total = 0;
    for (let m = 0; m < 15; m++) total = Math.max(total, table[m * 2] + table[m * 2 + 1]);
    renderer.setMeshes(f32(vertices).slice(0, floats), u32(indices).slice(0, total), table);
    for (const buffer of [vertices, indices, ranges]) wasm.blood_free(buffer[0], buffer[1] * 4, 16);
  }
  const buffers = {
    input: alloc(24), out: alloc(16000 * 16), trunks: alloc(20 * 64),
    camera: alloc(48), counts: alloc(20), events: alloc(24 * 4), hud: alloc(16), strokes: alloc(6000 * 12),
  };

  const toast = (() => {
    let timer = 0;
    return (text) => {
      $('toast').textContent = text;
      $('toast').hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => { $('toast').hidden = true; }, 2200);
    };
  })();

  function sync() {
    for (const b of $('characters').children) b.setAttribute('aria-pressed', String(Number(b.dataset.kind) === state.kind));
    $('leg').value = state.leg;
    $('pairs').value = state.pairs;
    $('speed').value = state.speed;
    $('leg-value').textContent = `${Math.round(state.leg * 100)}%`;
    $('pairs-value').textContent = state.pairs * 2;
    $('speed-value').textContent = `${Math.round(state.speed * 100)}%`;
    for (const id of ['inside', 'crowd']) $(id).setAttribute('aria-pressed', String(state[id]));
    $('legend').hidden = !state.inside;
    $('mute').setAttribute('aria-pressed', String(sound.muted()));
    $('mute').textContent = sound.muted() ? 'Som desligado' : 'Som ligado';
    $('rock').setAttribute('aria-pressed', String(state.tool === 'drop'));
    $('ball').setAttribute('aria-pressed', String(state.tool === 'throw'));
  }
  function chooseKind(kind) {
    state.kind = kind;
    state.pairs = PAIRS[kind];
    choose = kind + 1;
    sync();
  }
  function toggle(name) {
    if (name === 'mute') {
      sound.start();
      sound.setMuted(!sound.muted());
    } else state[name] = !state[name];
    if (name === 'pause') toast(state.pause ? 'Pausado' : 'Continuando');
    sync();
  }
  function slide(name, amount) {
    const range = { leg: [0.6, 1.5], pairs: [1, 6], speed: [0, 1] }[name];
    state[name] = Math.min(range[1], Math.max(range[0], Math.round((state[name] + amount) * 100) / 100));
    sync();
  }

  NAMES.forEach((name, i) => {
    const button = document.createElement('button');
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[i]}</svg>`;
    button.setAttribute('aria-label', name);
    button.title = `${name} (${i + 1})`;
    button.dataset.kind = i;
    button.addEventListener('click', () => { sound.start(); chooseKind(i); });
    $('characters').append(button);
  });
  for (const id of ['leg', 'pairs', 'speed']) {
    $(id).addEventListener('input', () => {
      state[id] = Number($(id).value);
      sync();
    });
  }
  for (const id of ['inside', 'crowd', 'mute']) $(id).addEventListener('click', () => toggle(id));
  $('ball').addEventListener('click', () => { state.tool = 'throw'; sync(); });
  $('rock').addEventListener('click', () => { state.tool = 'drop'; sync(); });
  $('restart').addEventListener('click', () => { restart = true; });
  $('open').addEventListener('click', () => {
    const closed = $('panel').classList.toggle('closed');
    $('open').setAttribute('aria-expanded', String(!closed));
  });

  const input = createInput(canvas, {
    gesture: () => sound.start(),
    tool: () => state.tool,
    device: (name) => { $('hint').textContent = HINTS[name]; document.body.dataset.device = name; },
    connected: (on) => toast(on ? 'Controle conectado' : 'Controle desconectado'),
    choose: chooseKind,
    next: () => chooseKind((state.kind + 1) % NAMES.length),
    restart: () => { restart = true; },
    toggle,
    slide,
  });
  $('hint').textContent = HINTS[input.device()];
  document.body.dataset.device = input.device();
  sync();

  let width = 0;
  let height = 0;
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(2, Math.round(canvas.clientHeight * ratio));
    if (w === width && h === height) return;
    width = w;
    height = h;
    canvas.width = w;
    canvas.height = h;
    renderer.resize(w, h);
  }

  const values = new Float32Array(24);
  const frames = [];
  const costs = [];
  let camera = null;
  let hud = null;
  let previous = performance.now();

  // The ray under a point of the screen, from the camera of the last frame.
  function ray(point, at) {
    const box = canvas.getBoundingClientRect();
    const x = (point[0] - box.left) / box.width * 2 - 1;
    const y = 1 - (point[1] - box.top) / box.height * 2;
    const c = camera;
    values.set([c[16], c[17], c[18]], at);
    for (let i = 0; i < 3; i++) values[at + 3 + i] = c[28 + i] + c[20 + i] * x * c[23] / c[27] + c[24 + i] * y / c[27];
  }

  function step(dt) {
    const i = input.take(dt);
    values.fill(0);
    values.set([state.pause ? 0 : dt, i.x, i.y, i.yaw, i.pitch, i.zoom]);
    const act = i.throw ?? i.drop;
    if (act && camera && !state.pause) {
      values[i.throw ? 6 : 7] = 1;
      ray(act, 8);
    }
    values.set([choose, state.leg, state.pairs, state.speed, +i.run, width / height, +state.crowd, +restart, +state.inside], 14);
    choose = 0;
    restart = false;
    f32(buffers.input).set(values);
    const start = performance.now();
    const b = buffers;
    const events = wasm.walk_frame(handle, ...b.input, ...b.out, ...b.trunks, ...b.strokes, ...b.camera, ...b.counts, ...b.events, ...b.hud);
    costs.push(performance.now() - start);
    if (costs.length > 900) costs.shift();
    const counts = u32(b.counts).slice();
    let total = 0;
    for (let m = 0; m < 15; m++) total += counts[m];
    camera = f32(b.camera).slice();
    hud = f32(b.hud).slice();
    const e = f32(b.events);
    for (let n = 0; n < events; n++) {
      const [kind, strength, material, pan] = [e[n * 4], e[n * 4 + 1], e[n * 4 + 2], e[n * 4 + 3]];
      sound.play(kind, strength, material, pan);
      if (kind === 2) input.rumble(strength, 120);
      if (kind === 3) input.rumble(0.8, 300);
    }
    return { camera, counts, instances: f32(b.out).subarray(0, total * 16), trunks: f32(b.trunks), lines: f32(b.strokes), inside: state.inside };
  }

  const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  let invited = -1;
  function status() {
    // Once for each body, at the mouth of the cave.
    if (hud[10] > 13.8 && hud[12] < 1.5 && invited !== hud[0]) {
      invited = hud[0];
      toast(hud[0] === 2 || hud[0] === 3 ? 'Siga as setas: suba a parede e ande no teto' : 'Caverna: escolha a aranha para andar no teto');
    }
    const family = hud[1] === 1 ? 0 : hud[1] === 2 ? 1 : 2;
    set('status', `${NAMES[hud[0]]} · ${MODES[hud[4]] || (hud[3] < 0.08 ? 'parado' : GAITS[family][hud[5]])} · ${hud[3].toFixed(1)} m/s · quedas ${hud[6]}`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - previous) / 1000, 0.05);
    previous = now;
    if (document.hidden) return;
    frames.push(dt);
    if (frames.length > 900) frames.shift();
    resize();
    renderer.draw(step(dt));
    status();
  }
  step(0.016);
  step(0.016);
  $('loading').hidden = true;
  requestAnimationFrame(frame);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail('A placa de vídeo reiniciou. Recarregue a página.');
  });

  // For the scripted checks.
  window.walk = {
    hud: () => hud && Array.from(hud),
    camera: () => camera && Array.from(camera),
    stats: () => ({ frames: frames.slice(), costs: costs.slice() }),
    set: (name, value) => { if (name === 'kind') chooseKind(value); else { state[name] = value; sync(); } },
    renderer: () => gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
  };
}

// The page shows its loading text before the stage is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    main();
  } catch (error) {
    console.error(error);
    fail(`Não foi possível iniciar: ${error.message}`);
  }
}, 0));
