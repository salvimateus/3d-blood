// Reads the mouse, keyboard, touch and controller, moves Blood and the gas one step at a time, and draws.
const query = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const fail = (text) => { $('loading').textContent = text; $('loading').hidden = false; };
const number = (name, fallback) => (query.has(name) ? Number(query.get(name)) : fallback);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const touch = matchMedia('(pointer: coarse)').matches;
const desktop = !touch && (navigator.hardwareConcurrency || 4) >= 8;
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private window */ } },
};

const GRIDS = [96, 128, 160, 192, 224, 256];
const QUALITY = {
  alta: { grid: 96, volume: 0.5, steps: 90, shadow: 512, scale: 1, dpr: 1, iterations: 22 },
  ultra: { grid: 128, volume: 0.5, steps: 160, shadow: 1024, scale: 1, dpr: 1.5, iterations: 30 },
  extremo: { grid: 192, volume: 0.67, steps: 260, shadow: 2048, scale: 1, dpr: 2, iterations: 40 },
};
// Extremo is never remembered: the page always starts in Ultra or Alta.
const chosen = query.get('q') || store.get('fire-q') || (desktop ? 'ultra' : 'alta');
const qualityName = QUALITY[chosen] ? chosen : 'alta';
const quality = { ...QUALITY[qualityName] };
if (GRIDS.includes(number('grid', 0))) quality.grid = number('grid', 0);
quality.scale = clamp(number('scale', quality.scale), 0.5, 2);
quality.steps = clamp(number('steps', quality.steps), 40, 400);
const DT = 1 / 60;

// What the palette offers: material, name, what it does.
const THINGS = [
  [0, 'Lenha seca', 'Pega fogo em alguns segundos, queima devagar e vira brasa.'],
  [1, 'Lenha molhada', 'Primeiro ferve a água e solta vapor; só depois acende, com muita fumaça.'],
  [2, 'Carvão', 'Demora a acender, quase não faz chama e fica em brasa por muito tempo.'],
  [3, 'Fardo de palha', 'Acende fácil e queima rápido, com chama alta.'],
  [4, 'Barraca', 'Pano fino: o fogo corre por ele em poucos segundos.'],
  [5, 'Galão de gasolina', 'Perto do calor derrama. O líquido boia na água: use espuma ou areia.'],
  [6, 'Botijão de gás', 'Aquecido, solta um jato de fogo; muito quente, estoura.'],
  [7, 'Trilha de pólvora', 'Leva o fogo daqui até a fogueira num instante.'],
  [8, 'Fogos', 'Quando o calor chega, sobem e estouram em cores.'],
  [9, 'Pneu', 'Difícil de acender; queima por muito tempo com fumaça preta.'],
  [10, 'Corda com carga', 'A corda queima e a carga cai.'],
  [11, 'Plástico', 'Amolece, derrete e pinga fogo.'],
  [12, 'Pedras', 'Não queimam. Seguram o fogo.'],
  [13, 'Viga de aço', 'Não queima; muito quente, brilha e entorta.'],
  [14, 'Vidro', 'Trinca quando esquenta de um lado só.'],
  [15, 'Cobre', 'Deixa a chama verde.'],
  [16, 'Sal azul', 'Deixa a chama azul.'],
  [17, 'Sal de cozinha', 'Deixa a chama laranja.'],
  [18, 'Gelo', 'Derrete e molha o chão.'],
  [19, 'Areia', 'Abafa o fogo do que cobre.'],
];
// The tools: what the hand holds. Numbers are the codes of Blood.
const TOOLS = { place: -1, hose: 0, torch: 1, foam: 2, sand: 3, bucket: 4, co2: 5 };

function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: query.has('shot') });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para o fogo.');
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = loadWasm(bytes);
  const sizes = lend(wasm, 10, Uint32Array);
  wasm.fire_sizes(...sizes.args);
  const [maxPieces, maxParticles, maxSources, sourceFloats, drawnFloats, ground] = sizes.view;

  let gas;
  let renderer;
  try {
    const n = quality.grid;
    gas = createGas(gl, { nx: n, ny: n * 3 / 2, nz: n }, maxSources, maxPieces);
    renderer = createRenderer(gl, wasm, gas, quality);
  } catch (error) {
    console.error(error);
    if (qualityName === 'extremo') return reload({ q: 'ultra', lost: '1' });
    return fail('Não foi possível preparar os gráficos neste navegador.');
  }
  gas.air.iterations = quality.iterations;
  const sound = createSound();

  const input = lend(wasm, 9);
  const probe = lend(wasm, maxPieces * 4);
  const coarse = lend(wasm, 32 * 48 * 32 * 4);
  const drawn = lend(wasm, maxPieces * drawnFloats);
  const particles = lend(wasm, maxParticles * 8);
  const sources = lend(wasm, maxSources * sourceFloats);
  const places = lend(wasm, maxPieces * 4);
  const info = lend(wasm, 10);
  const view = lend(wasm, 8);
  const camera = lend(wasm, 33);
  const hit = lend(wasm, 3);
  const map = lend(wasm, ground * ground * 4, Uint8Array);
  const hand = lend(wasm, 3);
  const books = lend(wasm, 8, Float64Array);
  let world = wasm.fire_new();

  const scene = { camera: new Float32Array(33), time: 0, steps: quality.steps, wind: 0 };
  let tool = TOOLS.torch;
  if (query.has('tool')) tool = TOOLS[query.get('tool')] ?? tool;
  let thing = 0;
  let held = false;
  let pinned = null;
  let trigger = false;
  let torchPad = false;
  let paused = false;
  let device = touch ? 'touch' : 'keys';
  let pointer = { x: 0.5, y: 0.6 };
  let owed = 0;
  let windAngle = 0;
  let windForce = 0.15;
  let pieceCount = 0;
  let frames = 0;
  let fps = 0;
  let fpsAt = performance.now();
  let panelAt = 0;
  let stepMs = 0;
  let bang = 0;
  let lastLight = [];
  const spikes = [];
  const move = { yaw: 0, pitch: 0, zoom: 1, right: 0, forward: 0 };
  const keys = new Set();

  const aim = () => {
    const centre = device === 'pad';
    const sx = centre ? 0 : pointer.x * 2 - 1;
    const sy = centre ? 0 : 1 - pointer.y * 2;
    wasm.fire_pick(world, ...camera.args, sx, sy, ...hit.args);
    return [...hit.view];
  };
  // The hand is a little below and to the right of the eye.
  const handAt = () => {
    const c = scene.camera;
    return [0, 1, 2].map((k) => Math.max(k === 1 ? 0.6 : -99, c[16 + k] + c[25 + k] * 1.2 + c[19 + k] * 0.7 - c[22 + k] * 0.55));
  };
  const command = (id, a, b, c) => {
    hand.view.set(handAt());
    wasm.fire_command(world, id, a, b, c, ...hand.args);
  };
  const place = (kind, x, z) => { command(0, kind, x, z); sound.thud(); };
  const bucket = (at) => { command(1, at[0], at[1], at[2]); sound.throwWater(); };

  const actions = {
    tool(name) { tool = TOOLS[name]; },
    thing(id) { thing = id; tool = TOOLS.place; },
    view(id) { view.view.fill(0); view.view[7] = id; view.view[0] = canvas.width / canvas.height; view.view[4] = 1; wasm.fire_camera(world, ...view.args, ...camera.args); },
    pause() { paused = !paused; sound.pause(paused); },
    mute() { sound.mute(!sound.muted); },
    reset() { world = wasm.fire_new(); gas.reset(); },
    hide() { document.body.classList.toggle('clean'); },
    quality() { store.set('fire-q', qualityName === 'ultra' ? 'alta' : 'ultra'); reload({}); },
    light() { command(0, 7, -2.4, -0.2); },
  };
  const press = (name, value) => actions[name]?.(value);

  // --- interface ------------------------------------------------------------
  const list = $('things');
  const GROUPS = { burn: [0, 3, 4, 5, 6, 7, 8], slow: [1, 2, 9, 10, 11], inert: [12, 13, 14, 15, 16, 17, 18, 19] };
  let openGroup = '';
  let folding = 0;
  // A group stays open for a while, then gives the screen back.
  const show = (group) => {
    openGroup = group;
    clearTimeout(folding);
    list.hidden = !GROUPS[group];
    $('douse').hidden = group !== 'douse';
    for (const b of list.children) b.hidden = !GROUPS[group]?.includes(Number(b.dataset.thing));
    for (const b of document.querySelectorAll('[data-group]')) b.setAttribute('aria-expanded', b.dataset.group === group);
    if (group) folding = setTimeout(() => show(''), 7000);
  };
  for (const b of document.querySelectorAll('[data-group]')) b.addEventListener('click', () => { show(openGroup === b.dataset.group ? '' : b.dataset.group); b.blur(); });
  $('douse').addEventListener('click', () => show('douse'));
  list.addEventListener('click', () => show(openGroup));
  THINGS.forEach(([id, name, line]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.title = line;
    b.dataset.thing = id;
    b.addEventListener('click', () => { actions.thing(id); b.blur(); });
    list.append(b);
  });
  for (const button of document.querySelectorAll('[data-do]')) {
    button.addEventListener('click', () => { press(button.dataset.do, button.dataset.value && (isNaN(button.dataset.value) ? button.dataset.value : Number(button.dataset.value))); button.blur(); });
  }
  const wind = $('wind');
  const windDir = $('winddir');
  wind.addEventListener('input', () => { windForce = wind.value / 100; });
  windDir.addEventListener('input', () => { windAngle = windDir.value * Math.PI / 180; });
  if (query.has('lost')) $('notice').hidden = false;

  const sliders = [['grid', GRIDS, quality.grid, (v) => `${v}×${v * 3 / 2}×${v} (${(v * v * v * 1.5 / 1e6).toFixed(1).replace('.', ',')} milhões)`],
    ['steps', [90, 160, 260, 400], quality.steps, (v) => `${v} passos por raio`],
    ['scale', [1, 1.5, 2], quality.scale, (v) => `${v * 100}%`]];
  const wanted = {};
  for (const [id, values, current, label] of sliders) {
    const el = $(id);
    el.max = values.length - 1;
    el.value = Math.max(0, values.indexOf(current));
    const show = () => { wanted[id] = values[el.value]; $(`${id}-label`).textContent = label(wanted[id]); };
    el.addEventListener('input', show);
    show();
  }
  $('apply').addEventListener('click', () => reload({ q: 'extremo', ...wanted }));
  $('leave').hidden = qualityName !== 'extremo';
  $('leave').addEventListener('click', () => reload({ q: 'ultra' }));
  if (qualityName === 'extremo') $('more').open = true;
  $('quality').textContent = `Qualidade: ${{ extremo: 'Extremo', ultra: 'Ultra', alta: 'Alta' }[qualityName]}`;

  const wake = () => sound.start();
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);

  const use = () => {
    const at = aim();
    if (tool === TOOLS.place) place(thing, at[0], at[2]);
    else if (tool === TOOLS.bucket) bucket(at);
    else held = true;
  };
  const pointers = new Map();
  let spread = 0;
  const at = (event) => { pointer = { x: event.clientX / innerWidth, y: event.clientY / innerHeight }; };
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button });
    device = event.pointerType === 'touch' ? 'touch' : 'keys';
    at(event);
    spread = 0;
    if (pointers.size > 1) { held = false; return; }
    if (event.button === 0 && !event.shiftKey) use();
  });
  canvas.addEventListener('pointermove', (event) => {
    at(event);
    const p = pointers.get(event.pointerId);
    if (!p) return;
    const mx = event.clientX - p.x;
    const my = event.clientY - p.y;
    p.x = event.clientX;
    p.y = event.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) move.zoom *= spread / Math.max(now, 1);
      spread = now;
      move.yaw -= mx * 0.003;
      move.pitch += my * 0.0025;
    } else if (p.button === 1) {
      move.right -= mx * 0.0016;
      move.forward += my * 0.0016;
    } else if (p.button === 2 || event.shiftKey) {
      move.yaw -= mx * 0.005;
      move.pitch += my * 0.004;
    }
  });
  const release = (event) => { pointers.delete(event.pointerId); spread = 0; held = false; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => { event.preventDefault(); move.zoom *= Math.exp(clamp(event.deltaY, -200, 200) * 0.0012); }, { passive: false });

  const KEY_TOOLS = { Digit1: 'place', Digit2: 'hose', Digit3: 'torch', Digit4: 'bucket', Digit5: 'foam', Digit6: 'sand', Digit7: 'co2' };
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target.type === 'range') return;
    device = 'keys';
    keys.add(event.code);
    if (event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    if (KEY_TOOLS[event.code]) actions.tool(KEY_TOOLS[event.code]);
    if (event.code === 'Space') use();
    if (event.code === 'KeyN') press('reset');
    if (event.code === 'KeyP') press('pause');
    if (event.code === 'KeyM') press('mute');
    if (event.code === 'KeyH') press('hide');
    if (event.code === 'KeyC') press('view', 1 + (++viewIndex % 5));
  });
  addEventListener('keyup', (event) => { keys.delete(event.code); if (event.code === 'Space') held = false; });
  addEventListener('blur', () => { keys.clear(); held = false; });
  let viewIndex = 0;

  // --- controller -------------------------------------------------------------
  let pad = null;
  let last_ = [];
  const standard = () => {
    const source = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    if (!source || source.mapping === 'standard' || source.axes.length < 6 || !/xbox|x-box|045e/i.test(source.id)) return source ?? null;
    const button = (i) => source.buttons[i] ?? { pressed: false, value: 0 };
    const axis = (i) => source.axes[i] ?? 0;
    const trig = (i) => ({ pressed: axis(i) > -0.3, value: (axis(i) + 1) / 2 });
    const cross = (pressed) => ({ pressed, value: +pressed });
    return { vibrationActuator: source.vibrationActuator, axes: [axis(0), axis(1), axis(3), axis(4)],
      buttons: [button(0), button(1), button(2), button(3), button(4), button(5), trig(2), trig(5), button(6), button(7), button(9), button(10), cross(axis(7) < -0.5), cross(axis(7) > 0.5), cross(axis(6) < -0.5), cross(axis(6) > 0.5)] };
  };
  const dead = (x, y) => {
    const length = Math.hypot(x, y);
    if (length < 0.14) return [0, 0];
    const s = Math.min(1, (length - 0.14) / 0.86) / length;
    return [x * s, y * s];
  };
  const rumble = (strength) => pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 160, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
  const PAD_TOOLS = ['hose', 'bucket', 'foam', 'sand', 'co2', 'place'];
  function readPad(dt) {
    pad = standard();
    if (!pad) return;
    const [lx, ly] = dead(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const [rx, ry] = dead(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    const down = pad.buttons.map((b) => b.pressed);
    const value = (i) => pad.buttons[i]?.value ?? 0;
    const hits = (i) => down[i] && !last_[i];
    if (lx || ly || rx || ry || down.some(Boolean)) device = 'pad';
    if (down.some(Boolean) && navigator.userActivation?.hasBeenActive) sound.start();
    move.right += lx * dt * 0.8;
    move.forward -= ly * dt * 0.8;
    move.yaw -= rx * dt * 2.2;
    move.pitch += ry * dt * 1.5;
    if (value(12)) move.zoom *= Math.exp(-dt * 1.3);
    if (value(13)) move.zoom *= Math.exp(dt * 1.3);
    if (hits(14) || hits(15)) {
      const i = PAD_TOOLS.indexOf(Object.keys(TOOLS).find((k) => TOOLS[k] === tool));
      actions.tool(PAD_TOOLS[(i + (hits(15) ? 1 : PAD_TOOLS.length - 1)) % PAD_TOOLS.length]);
    }
    const right = value(7) > 0.3;
    if (right && !trigger) { if (tool === TOOLS.place) actions.tool('hose'); use(); }
    if (!right && trigger) held = false;
    trigger = right;
    torchPad = value(6) > 0.3;
    if (hits(0)) { const p = aim(); place(thing, p[0], p[2]); }
    if (hits(1)) bucket(aim());
    if (hits(2)) { const p = aim(); place(0, p[0], p[2]); }
    if (hits(3)) press('reset');
    if (hits(8)) press('view', 1 + (++viewIndex % 5));
    if (hits(9)) press('pause');
    if (hits(4) || hits(5)) {
      const i = THINGS.findIndex((t) => t[0] === thing);
      actions.thing(THINGS[(i + (hits(5) ? 1 : THINGS.length - 1)) % THINGS.length][0]);
    }
    last_ = down;
  }

  // --- the fire lights the scene: four lights from the hot gas ----------------
  function lights() {
    const d = gas.coarseData;
    const groups = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, w: 0 }));
    for (let y = 0; y < 48; y++) {
      for (let z = 0; z < 32; z++) {
        for (let x = 0; x < 32; x++) {
          const T = d[(y * 1024 + z * 32 + x) * 4];
          if (T < 750) continue;
          const w = ((T - 700) / 1000) ** 2;
          const px = (x + 0.5) * 0.2 - 3.2, py = (y + 0.5) * 0.2, pz = (z + 0.5) * 0.2 - 3.2;
          const g = groups[px > 1.4 ? 2 : (Math.abs(px) > 1.3 || Math.abs(pz) > 1.3) ? 3 : py > 1.1 ? 1 : 0];
          g.x += px * w; g.y += py * w; g.z += pz * w; g.w += w;
        }
      }
    }
    // The main light is the largest one.
    groups.sort((a, b) => b.w - a.w);
    return groups.map((g) => {
      if (g.w < 0.02) return { x: 0, y: 0.5, z: 0, colour: [0, 0, 0] };
      // The flames leap, and so does their light.
      const flicker = 1 + 0.16 * Math.sin(scene.time * 11.3 + g.y) + 0.1 * Math.sin(scene.time * 23.7 + g.x) + 0.07 * Math.sin(scene.time * 5.1);
      const power = Math.min(8, Math.pow(g.w, 0.45) * 1.2) * flicker;
      return { x: g.x / g.w, y: g.y / g.w + 0.1, z: g.z / g.w, colour: [power, power * 0.45, power * 0.14] };
    });
  }

  // --- panel ----------------------------------------------------------------
  const HINTS = {
    keys: 'Botão esquerdo usa a ferramenta · direito gira · roda aproxima · WASD move · 1–7 ferramentas · C vistas · N recomeça',
    pad: 'RT usa · LT tocha · A coloca · B balde · X lenha · LB/RB material · ◀▶ ferramenta · Y recomeça · ☰ pausa',
    touch: 'Um dedo usa a ferramenta · dois dedos giram e aproximam',
  };
  const fixed = (x, d = 0) => x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const text = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };
  function panel(now) {
    if (now - panelAt < 200) return;
    panelAt = now;
    let hottest = 288;
    for (let k = 0; k < gas.coarseData.length; k += 4) if (gas.coarseData[k] > hottest) hottest = gas.coarseData[k];
    wasm.fire_ledger(world, ...books.args);
    const burnt = info.view[6] > 0 ? clamp(1 - info.view[5] / info.view[6], 0, 1) : 0;
    text('temp', `${fixed(hottest - 273)} °C`);
    text('burnt', `${fixed(burnt * 100)}%`);
    text('water', `${fixed(books.view[0], 1)} L`);
    text('steam', `${fixed(books.view[4], 1)} L`);
    text('fps', fixed(fps));
    text('worst', `${fixed(Math.max(0, ...spikes.map((s) => s[1])))} ms`);
    text('physics', `${fixed(stepMs, 1)} ms`);
    text('cells', `${gas.grid.nx}×${gas.grid.ny}×${gas.grid.nz}`);
    text('count', `${fixed(pieceCount)} peças · ${fixed(info.view[1])} partículas`);
    text('hint', device === 'pad' && !sound.running ? `${HINTS.pad} · clique uma vez para ligar o som` : HINTS[device]);
    const current = THINGS.find((t) => t[0] === thing);
    text('line', tool === TOOLS.place ? `${current[1]}: ${current[2]}` : {
      0: 'Mangueira: esfria, molha e faz vapor.', 1: 'Tocha: acende onde encostar.', 2: 'Espuma: cobre e abafa; é o que apaga gasolina.',
      3: 'Areia: cobre e tira o ar.', 4: 'Balde: doze litros de uma vez.', 5: 'CO₂: expulsa o oxigênio e esfria; não molha.',
    }[tool]);
    for (const b of document.querySelectorAll('[data-thing]')) b.setAttribute('aria-pressed', tool === TOOLS.place && Number(b.dataset.thing) === thing);
    for (const b of document.querySelectorAll('[data-do="tool"]')) b.setAttribute('aria-pressed', TOOLS[b.dataset.value] === tool);
    $('pause').setAttribute('aria-pressed', paused);
    text('mute', sound.muted ? 'Som desligado' : 'Som ligado');
  }

  function size() {
    const ratio = Math.min(devicePixelRatio || 1, quality.dpr);
    const width = Math.max(2, Math.round(innerWidth * ratio));
    const height = Math.max(2, Math.round(innerHeight * ratio));
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    renderer.resize(width, height, quality.scale);
  }

  let last = performance.now();
  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    fail('A placa de vídeo reiniciou. Recarregando…');
    setTimeout(() => (qualityName === 'extremo' ? reload({ q: 'ultra', lost: '1' }) : location.reload()), 1500);
  });
  document.addEventListener('visibilitychange', () => { sound.pause(document.hidden || paused); last = performance.now(); });

  // One fixed step of the world and of the gas.
  function step() {
    const using = held || torchPad;
    const code = torchPad ? TOOLS.torch : tool;
    const target = using || (code >= 0 && code !== TOOLS.torch) ? pinned ?? aim() : [0, -9, 0];
    const from = handAt();
    input.view.set([DT, Math.max(code, 0), using && code >= 0 ? 1 : 0, ...target, ...from]);
    probe.view.set(gas.probes.data.subarray(0, maxPieces * 4));
    coarse.view.set(gas.coarseData);
    wasm.fire_step(world, ...input.args, ...probe.args, ...coarse.args, ...drawn.args, ...particles.args, ...sources.args, ...places.args, ...info.args);
    pieceCount = info.view[0];
    gas.step(DT, sources.view, info.view[2]);
    gas.exchange(places.view, info.view[8]);
    scene.time += DT;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (lost) return;
    const frameMs = now - last;
    last = now;
    const dt = Math.min(0.1, Math.max(0, frameMs / 1000));
    if (!document.hidden) spikes.push([now, frameMs]);
    while (spikes.length && now - spikes[0][0] > 5000) spikes.shift();
    size();
    frames += 1;
    if (now - fpsAt > 500) { fps = frames * 1000 / (now - fpsAt); frames = 0; fpsAt = now; }
    readPad(dt);
    const axis = (plus, minus) => (keys.has(plus) ? 1 : 0) - (keys.has(minus) ? 1 : 0);
    move.right += axis('KeyD', 'KeyA') * dt * 0.7;
    move.forward += axis('KeyW', 'KeyS') * dt * 0.7;
    move.yaw += axis('ArrowLeft', 'ArrowRight') * dt * 1.6;
    move.pitch += axis('ArrowUp', 'ArrowDown') * dt * 1.1;
    scene.wind = Math.cos(windAngle) * windForce;
    gas.air.wind = [Math.cos(windAngle) * windForce * 3.5, 0, Math.sin(windAngle) * windForce * 3.5];

    const distance = scene.camera[16] === 0 ? 7 : Math.hypot(scene.camera[16] - scene.camera[30], scene.camera[17] - scene.camera[31], scene.camera[18] - scene.camera[32]);
    view.view.set([canvas.width / canvas.height, dt, move.yaw, move.pitch, move.zoom, move.right * distance, move.forward * distance, 0]);
    move.yaw = move.pitch = move.right = move.forward = 0;
    move.zoom = 1;
    wasm.fire_camera(world, ...view.args, ...camera.args);
    scene.camera.set(camera.view);

    // Fixed steps; a slow card gets slow motion, never a longer step.
    owed += paused ? 0 : dt;
    let count = Math.floor(owed / DT);
    if (count > 2) { count = 2; owed = 0; } else owed -= count * DT;
    const began = performance.now();
    for (let k = 0; k < count; k++) step();
    if (count) stepMs += ((performance.now() - began) / count - stepMs) * 0.1;
    if (!count) {
      input.view.fill(0);
      wasm.fire_step(world, ...input.args, ...probe.args, ...coarse.args, ...drawn.args, ...particles.args, ...sources.args, ...places.args, ...info.args);
    }

    if (info.view[7] > bang + 0.2) { sound.bang(info.view[7]); rumble(1); }
    bang = info.view[7];
    wasm.fire_ground(world, ...map.args);
    renderer.ground(map.view);
    lastLight = lights();
    renderer.lights(lastLight);
    renderer.pieces(drawn.view, pieceCount);
    renderer.sparks(particles.view, info.view[1]);
    renderer.render(scene);
    sound.update({ heat: paused ? 0 : info.view[3], steam: paused ? 0 : info.view[4], hose: held && tool >= 0, wind: windForce, distance, dt });
    $('reticle').hidden = device !== 'pad';
    panel(now);
  }

  window.fire = {
    ready: true,
    get fps() { return fps; },
    get soundRunning() { return sound.running; },
    get info() {
      wasm.fire_ledger(world, ...books.args);
      return { quality: qualityName, grid: gas.grid.nx, fps, stepMs, pieces: pieceCount, heat: info.view[3], fuelLeft: info.view[5], fuelStart: info.view[6], steam: info.view[4], particles: info.view[1], sources: info.view[2], books: [...books.view], lights: lastLight, error: gl.getError(), worst: Math.max(0, ...spikes.map((s) => s[1])) };
    },
    measure: () => gas.measure(),
    nans() {
      const d = gas.coarseData;
      const bad = [0, 0, 0, 0];
      let vmax = 0, tmax = 0, hot = 0, top = 0;
      for (let k = 0; k < d.length; k += 4) {
        for (let i = 0; i < 4; i++) if (!Number.isFinite(d[k + i])) bad[i]++;
        tmax = Math.max(tmax, d[k] || 0);
        if (d[k] > 900) { hot++; top = Math.max(top, Math.floor(k / 4096) * 0.2); }
        vmax = Math.max(vmax, Math.abs(d[k + 2]) || 0);
      }
      return { bad: bad.reduce((a, b) => a + b), tmax: Math.round(tmax), vmax: +vmax.toFixed(2), hot, top: +top.toFixed(1) };
    },
    given() {
      const s = sources.view;
      let fuel = 0, heat = 0;
      for (let k = 0; k < info.view[2]; k++) { fuel += s[k * 16 + 4]; heat += s[k * 16 + 5]; }
      const d = gas.coarseData;
      let fast = 0, up = 0, n = 0, far = 0, hot = 0;
      for (let k = 0; k < d.length; k += 4) {
        const speed = Math.hypot(d[k + 1], d[k + 2], d[k + 3]);
        fast = Math.max(fast, speed);
        if (speed > 2) n++;
        if (d[k] > 700) { hot++; up += d[k + 2]; far = Math.max(far, Math.floor(k / 4 / 1024) * 0.2); }
      }
      return [info.view[2], fuel, heat, fast, n, hot, up / Math.max(hot, 1), far];
    },
    air: gas.air,
    press,
    place,
    bucket,
    // For the pictures and the tests: use the current tool on a point for a while.
    look_at(x, z, distance) {
      // From the first view, whose target is (0.4, 0) and whose yaw is 0.25.
      actions.view(1);
      const s = Math.sin(0.25), k = Math.cos(0.25), dx = x - 0.4;
      view.view.set([canvas.width / canvas.height, 0, 0, 0.12, distance / 7.2, k * dx - s * z, -s * dx - k * z, 0]);
      wasm.fire_camera(world, ...view.args, ...camera.args);
    },
    hold(name, x, y, z) {
      tool = TOOLS[name];
      held = true;
      pinned = [x, y, z];
    },
    release() { held = false; pinned = null; },
    pools() {
      wasm.fire_ground(world, ...map.args);
      const d = map.view;
      let oil = 0, alight = 0, wet = 0, cover = 0;
      for (let k = 0; k < d.length; k += 4) { wet += d[k] > 10; oil += d[k + 1] > 10; cover += d[k + 2] > 10; alight += d[k + 3] > 10; }
      return { oil, alight, wet, cover };
    },
    books() { wasm.fire_ledger(world, ...books.args); return [...books.view]; },
    // Runs fixed steps with no drawing.
    async run(seconds, torchAt) {
      const channel = new MessageChannel();
      // The card's answers arrive only between tasks.
      const yield_ = () => new Promise((done) => { channel.port1.onmessage = done; channel.port2.postMessage(0); });
      for (let n = 0; n < seconds / DT; n++) {
        await yield_();
        if (torchAt && n * DT < torchAt[3]) {
          input.view.set([DT, 1, 1, torchAt[0], torchAt[1], torchAt[2], 0, 1, 5]);
          probe.view.set(gas.probes.data.subarray(0, maxPieces * 4));
          coarse.view.set(gas.coarseData);
          wasm.fire_step(world, ...input.args, ...probe.args, ...coarse.args, ...drawn.args, ...particles.args, ...sources.args, ...places.args, ...info.args);
          pieceCount = info.view[0];
          gas.step(DT, sources.view, info.view[2]);
          gas.exchange(places.view, info.view[8]);
          scene.time += DT;
        } else step();
        if (n % 4 === 3) gl.finish();
      }
      return gas.measure();
    },
    look(id) { const n = wasm.fire_look(world, id, ...probe.args); return Array.from(probe.view.slice(0, n * 4)); },
  };
  $('loading').hidden = true;
  size();
  requestAnimationFrame(frame);
  return undefined;
}

function reload(changes) {
  const next = new URLSearchParams(location.search);
  for (const key of ['q', 'grid', 'steps', 'scale', 'lost']) next.delete(key);
  for (const [key, value] of Object.entries(changes)) next.set(key, value);
  location.search = next.toString();
  return undefined;
}

requestAnimationFrame(() => setTimeout(start, 0));
