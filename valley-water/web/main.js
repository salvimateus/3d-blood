// Reads the keyboard, mouse, touch and controller, asks Blood for each frame and draws it.
const query = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const fail = (text) => { $('loading').textContent = text; $('loading').hidden = false; };
const number = (name, fallback) => (query.has(name) ? Number(query.get(name)) : fallback);
const threads = navigator.hardwareConcurrency || 4;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private window */ } },
};

const QUALITY = {
  ultra: { nx: 1280, nz: 640, workers: clamp(threads - 6, 2, 8), rockDetail: 6, treeSides: 16, treeSpacing: 2.5, grassSpacing: 0.48, shadow: 4096, samples: 4, reflect: true, drops: 160000, rich: 6, dpr: 2 },
  extremo: { nx: 4096, nz: 2048, workers: 0, meshNx: 2048, rockDetail: 8, treeSides: 18, treeSpacing: 1.9, grassSpacing: 0.34, shadow: 8192, samples: 4, reflect: true, drops: 60000, rich: 0, dpr: 2, particles: 1 << 20 },
  alta: { nx: 640, nz: 320, workers: clamp(threads - 4, 1, 3), rockDetail: 3, treeSides: 10, treeSpacing: 3.2, grassSpacing: 0.9, shadow: 2048, samples: 4, reflect: false, drops: 45000, rich: 0.8, dpr: 1 },
};
const touch = matchMedia('(pointer: coarse)').matches;
const desktop = !touch && threads >= 8;
const chosen = query.get('q') || store.get('valley-q') || (desktop ? 'ultra' : 'alta');
const qualityName = QUALITY[chosen] ? chosen : 'alta';
const quality = { ...QUALITY[qualityName] };
if (query.has('nx')) { quality.nx = number('nx', quality.nx); quality.nz = quality.nx / 2; }
if (query.has('workers')) quality.workers = number('workers', 1);
const extreme = qualityName === 'extremo';
// What "Exigir mais" offers. Extremo is never remembered: the page always starts in Ultra or Alta.
const CELLS = [1280, 2048, 3072, 4096, 6144];
const PARTICLES = [1 << 18, 1 << 19, 1 << 20, 1 << 21, 1 << 22];
const SCALES = [1, 1.5, 2];
let renderScale = 1;
if (extreme) {
  const cells = number('cells', quality.nx);
  quality.nx = CELLS.includes(cells) ? cells : 4096;
  quality.nz = quality.nx / 2;
  quality.particles = clamp(number('particles', quality.particles), PARTICLES[0], PARTICLES.at(-1));
  renderScale = SCALES.includes(number('scale', 1)) ? number('scale', 1) : 1;
}
// The grid that Blood reads for the camera, the floating things and the sound.
const worldNx = extreme ? 640 : quality.nx;
const reload = (changes) => {
  const next = new URLSearchParams(location.search);
  for (const key of ['q', 'nx', 'cells', 'particles', 'scale', 'lost', 'warm', 'view']) next.delete(key);
  for (const [key, value] of Object.entries(changes)) next.set(key, value);
  location.search = next.toString();
};

const GATE_SPEED = 0.3;
const OUTLET = [56, 54.2];

function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: query.has('shot') });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir a água.');
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = loadWasm(bytes);
  let renderer;
  let engine;
  const onState = () => {
    renderer.water(engine.state.view, engine.extra.view);
  };
  try {
    engine = extreme ? createGpuEngine(gl, bytes, wasm, quality, () => {}) : createEngine(bytes, wasm, quality, onState);
    renderer = createRenderer(gl, wasm, quality, engine);
  } catch (error) {
    console.error(error);
    if (extreme) return reload({ q: 'ultra', lost: '1' });
    return fail('Não foi possível preparar os gráficos neste navegador.');
  }
  engine.onError = (message) => { console.error(message); fail('A simulação parou. Recarregue a página.'); };
  const sound = createSound();

  const world = wasm.valley_world(worldNx, worldNx / 2, quality.drops);
  const input = lend(wasm, 10);
  const drops = lend(wasm, quality.drops * 8);
  const fall = lend(wasm, 40000);
  const bodies = lend(wasm, 16 * 17);
  const tiles = lend(wasm, (worldNx / 16) * (worldNx / 32) * 2);
  const camera = lend(wasm, 33);
  const info = lend(wasm, 12);
  const rockList = lend(wasm, 48 * 7);
  const hit = lend(wasm, 4);

  const scene = { camera: new Float32Array(33), bodies: new Float32Array(16 * 17), bodyCount: 0, gate: 0, time: 0 };
  let target = 0;
  let gate = 0;
  let opened = false;
  let paused = false;
  let slow = false;
  let rockMode = false;
  let ready = false;
  let device = touch ? 'touch' : 'keys';
  let cameraMode = 2;
  let dropCount = 0;
  let frames = 0;
  let fps = 0;
  let fpsAt = performance.now();
  let panelAt = 0;
  let mouse = null;
  const move = { yaw: 0, pitch: 0, zoom: 1, right: 0, forward: 0 };
  const keys = new Set();

  engine.onBed = () => {
    renderer.bed(engine.bed.view);
    if (ready) return;
    ready = true;
    $('loading').hidden = true;
    if (query.has('warm')) {
      const seconds = number('warm', 0);
      target = gate = number('gate', 1);
      opened = target > 0;
      engine.jump(Math.min(4, seconds), 0, target);
      const rest = () => {
        if (!engine.idle) return setTimeout(rest, 20);
        if (seconds > 4) engine.jump(seconds - 4, target, target);
        return undefined;
      };
      rest();
    }
    if (query.has('view')) command(0, number('view', 2));
  };

  const command = (id, a = 0, b = 0) => wasm.valley_command(world, id, a, b, ...engine.state.args, ...engine.bed.args);
  const rocksChanged = () => {
    const count = wasm.valley_user_rocks(world, ...rockList.args);
    const list = rockList.view.slice(0, count * 7);
    renderer.rocks(list);
    engine.command({ type: 'rocks', data: list });
  };
  const aspect = () => canvas.width / canvas.height;
  const aim = (sx = 0, sy = 0) => {
    if (!wasm.valley_pick(world, ...engine.bed.args, aspect(), sx, sy, ...hit.args)) return null;
    return [hit.view[0], hit.view[2]];
  };
  const screenPoint = () => (mouse && device === 'keys' ? [mouse.x / innerWidth * 2 - 1, 1 - mouse.y / innerHeight * 2] : [0, 0]);
  const addRock = (point) => { if (point && command(1, point[0], point[1])) { rocksChanged(); sound.stone(); rumble(0.5); } };
  const removeRock = (point) => { if (point && command(2, point[0], point[1])) { rocksChanged(); sound.stone(); } };

  const actions = {
    toggleGate() { target = target > 0.5 ? 0 : 1; },
    view(id) { command(0, id); },
    follow() { command(0, 6); },
    rock() { rockMode = !rockMode; },
    clearRocks() { command(6); rocksChanged(); },
    log() { command(3, OUTLET[0], OUTLET[1]); sound.splash(0.7); },
    boat() { command(4, OUTLET[0], OUTLET[1]); sound.splash(0.9); },
    slow() { slow = !slow; },
    pause() { paused = !paused; sound.pause(paused); },
    reset() {
      target = gate = 0;
      opened = false;
      engine.command({ type: 'reset' });
      command(5);
      command(0, 2);
    },
    mute() { sound.mute(!sound.muted); },
    hide() { document.body.classList.toggle('clean'); },
    quality() {
      store.set('valley-q', qualityName === 'ultra' ? 'alta' : 'ultra');
      reload({});
    },
  };
  const press = (name, value) => actions[name]?.(value);

  // --- interface ----------------------------------------------------------
  const wake = () => sound.start();
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);
  for (const button of document.querySelectorAll('[data-do]')) {
    button.addEventListener('click', () => { press(button.dataset.do, Number(button.dataset.value)); button.blur(); });
  }
  const slider = $('gate');
  slider.addEventListener('input', () => { target = slider.value / 100; });

  const KEYS = {
    KeyR: () => addRock(aim(...screenPoint())), KeyF: () => removeRock(aim(...screenPoint())),
    KeyT: () => press('log'), KeyB: () => press('boat'), KeyV: () => press('slow'), KeyP: () => press('pause'),
    KeyN: () => press('reset'), KeyM: () => press('mute'), KeyH: () => press('hide'), KeyG: () => press('toggleGate'),
    Digit1: () => press('view', 1), Digit2: () => press('view', 2), Digit3: () => press('view', 3),
    Digit4: () => press('view', 4), Digit5: () => press('view', 5), Digit6: () => press('follow'),
  };
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target === slider && event.code.startsWith('Arrow')) return;
    device = 'keys';
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
    keys.add(event.code);
    if (!event.repeat) {
      if (event.code === 'Space') press('toggleGate');
      else KEYS[event.code]?.();
    }
  });
  addEventListener('keyup', (event) => keys.delete(event.code));
  addEventListener('blur', () => keys.clear());

  const pointers = new Map();
  let travelled = 0;
  let spread = 0;
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button });
    if (pointers.size === 1) travelled = 0;
    spread = 0;
    device = event.pointerType === 'touch' ? 'touch' : 'keys';
  });
  canvas.addEventListener('pointermove', (event) => {
    mouse = { x: event.clientX, y: event.clientY };
    const held = pointers.get(event.pointerId);
    if (!held) return;
    const mx = event.clientX - held.x;
    const my = event.clientY - held.y;
    held.x = event.clientX;
    held.y = event.clientY;
    travelled += Math.abs(mx) + Math.abs(my);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) move.zoom *= spread / Math.max(now, 1);
      spread = now;
      move.right -= mx * 0.0012;
      move.forward += my * 0.0012;
    } else if (held.button === 1 || held.button === 2 || event.shiftKey) {
      if (travelled > 5) { move.right -= mx * 0.0016; move.forward += my * 0.0016; }
    } else if (travelled > 5) {
      move.yaw -= mx * 0.005;
      move.pitch += my * 0.004;
    }
  });
  const release = (event) => {
    const held = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    spread = 0;
    if (!held || travelled > 5 || pointers.size || event.type !== 'pointerup' || !rockMode) return;
    const point = aim(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
    if (held.button === 2) removeRock(point); else addRock(point);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    move.zoom *= Math.exp(clamp(event.deltaY, -200, 200) * 0.0012);
  }, { passive: false });

  // --- controller ---------------------------------------------------------
  let pad = null;
  let held = [];
  let viewIndex = 2;
  const standard = () => {
    const source = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    if (!source || source.mapping === 'standard' || source.axes.length < 6 || !/xbox|x-box|045e/i.test(source.id)) return source ?? null;
    // Xbox controllers on Linux can come without the mapping.
    const button = (i) => source.buttons[i] ?? { pressed: false, value: 0 };
    const axis = (i) => source.axes[i] ?? 0;
    const trigger = (i) => ({ pressed: axis(i) > -0.3, value: (axis(i) + 1) / 2 });
    const cross = (pressed) => ({ pressed, value: +pressed });
    return {
      vibrationActuator: source.vibrationActuator,
      axes: [axis(0), axis(1), axis(3), axis(4)],
      buttons: [button(0), button(1), button(2), button(3), button(4), button(5), trigger(2), trigger(5), button(6), button(7),
        button(9), button(10), cross(axis(7) < -0.5), cross(axis(7) > 0.5), cross(axis(6) < -0.5), cross(axis(6) > 0.5)],
    };
  };
  const dead = (x, y) => {
    const length = Math.hypot(x, y);
    if (length < 0.14) return [0, 0];
    const scale = Math.min(1, (length - 0.14) / 0.86) / length;
    return [x * scale, y * scale];
  };
  function readPad(dt) {
    pad = standard();
    if (!pad) return;
    const [lx, ly] = dead(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const [rx, ry] = dead(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    const value = (i) => pad.buttons[i]?.value ?? 0;
    const down = pad.buttons.map((b) => b.pressed);
    const hits = (i) => down[i] && !held[i];
    if (lx || ly || rx || ry || down.some(Boolean)) device = 'pad';
    // A browser starts sound only after a click or a key, never after a controller button alone.
    if (down.some(Boolean) && navigator.userActivation?.hasBeenActive) sound.start();
    move.right += lx * dt * 0.8;
    move.forward -= ly * dt * 0.8;
    move.yaw -= rx * dt * 2.2;
    move.pitch += ry * dt * 1.5;
    if (value(12)) move.zoom *= Math.exp(-dt * 1.3);
    if (value(13)) move.zoom *= Math.exp(dt * 1.3);
    target = clamp(target + (value(7) - value(6)) * dt * 0.6, 0, 1);
    if (hits(0)) addRock(aim());
    if (hits(1)) removeRock(aim());
    if (hits(2)) press('log');
    if (hits(8)) press('boat');
    if (hits(3)) press('reset');
    if (hits(9)) press('pause');
    if (hits(14)) press('slow');
    if (hits(15)) press('follow');
    if (hits(4) || hits(5)) {
      viewIndex = (viewIndex - 1 + (hits(5) ? 1 : 5)) % 6 + 1;
      press('view', viewIndex);
    }
    held = down;
  }
  function rumble(strength) {
    if (device === 'pad') pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 120, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
    if (device === 'touch') navigator.vibrate?.(Math.round(strength * 50));
  }
  addEventListener('gamepadconnected', () => { device = 'pad'; });

  // --- panel ----------------------------------------------------------------
  const HINTS = {
    keys: 'Espaço abre ou fecha · Q/E regulam · arraste gira · WASD move · 1–6 vistas · R pedra · F tira · T tronco · B barco · V lento · N recomeça',
    pad: 'RT abre · LT fecha · analógicos movem · LB/RB vistas · A pedra · B tira · X tronco · View barco · Y recomeça · ☰ pausa',
    touch: 'Use o controle deslizante para abrir · arraste para girar · pinça para aproximar',
  };
  const fixed = (x, d = 1) => x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const text = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };
  function panel(now) {
    if (now - panelAt < 200 || !engine.info.stats) return;
    panelAt = now;
    const { stats, stepMs, speed, dt, gateFlow } = engine.info;
    const depth = (x, z) => {
      const i = Math.floor(x / 220 * worldNx);
      const c = Math.floor(z / 110 * (worldNx / 2)) * worldNx + i;
      return engine.state.view[c * 4];
    };
    text('opening', `${Math.round(gate * 100)}%`);
    text('flow', `${fixed(Math.max(0, gateFlow))} m³/s`);
    text('upper', `${fixed(depth(30, 55))} m · ${fixed(stats.upper, 0)} m³`);
    text('lower', `${depth(188, 56) < 0.03 ? 'seco' : `${fixed(depth(188, 56))} m`} · ${fixed(stats.lower, 0)} m³`);
    text('fps', `${Math.round(fps)}`);
    text('physics', `${fixed(stepMs, 1)} ms/passo · ${Math.round(speed * (slow ? 0.3 : 1) * 100)}% do tempo real`);
    text('cells', `${quality.nx}×${quality.nz} · ${extreme ? 'GPU' : `${quality.workers} threads`} · dt ${fixed(dt * 1000, 1)} ms`);
    text('particles', (dropCount + renderer.particles).toLocaleString('pt-BR'));
    text('worst', `${fixed(Math.max(0, ...spikes.map((s) => s[1])), 0)} ms`);
    text('gpu', engine.info.gpuMs == null ? (extreme ? 'sem medida' : '–') : `${fixed(engine.info.gpuMs, 1)} ms na água`);
    text('hint', device === 'pad' && !sound.running ? `${HINTS.pad} · clique uma vez para ligar o som` : HINTS[device]);
    if (document.activeElement !== slider) slider.value = Math.round(target * 100);
    $('slow').setAttribute('aria-pressed', slow);
    $('rock').setAttribute('aria-pressed', rockMode);
    $('mute').setAttribute('aria-pressed', sound.muted);
    $('pause').setAttribute('aria-pressed', paused);
    text('mute', sound.muted ? 'Som desligado' : 'Som ligado');
    $('padhint').hidden = Boolean(pad) || !desktop || now > 20000;
  }
  text('quality', `Qualidade: ${{ extremo: 'Extremo', ultra: 'Ultra', alta: 'Alta' }[qualityName]}`);
  if (query.has('lost')) $('notice').hidden = false;

  // --- "Exigir mais" --------------------------------------------------------
  const sliders = [['cells', CELLS, extreme ? quality.nx : 4096, (v) => `${v}×${v / 2} (${fixed(v * v / 2e6, 1)} milhões)`],
    ['amount', PARTICLES, extreme ? quality.particles : 1 << 20, (v) => `${fixed(v / 1e6, 2)} milhões`],
    ['scale', SCALES, renderScale, (v) => `${v * 100}%`]];
  const chosenValue = {};
  for (const [id, values, current, label] of sliders) {
    const input = $(id);
    input.max = values.length - 1;
    input.value = Math.max(0, values.indexOf(current));
    const show = () => {
      chosenValue[id] = values[input.value];
      $(`${id}-label`).textContent = label(chosenValue[id]);
      // The render scale changes at once; cells and particles rebuild the valley.
      if (id === 'scale' && extreme) { renderScale = chosenValue[id]; canvas.width = 0; }
    };
    input.addEventListener('input', show);
    show();
  }
  $('apply').addEventListener('click', () => reload({ q: 'extremo', cells: chosenValue.cells, particles: chosenValue.amount, scale: chosenValue.scale }));
  $('apply').textContent = extreme ? 'Aplicar' : 'Ligar o Extremo';
  $('leave').hidden = !extreme;
  $('leave').addEventListener('click', () => reload({ q: 'ultra' }));
  if (extreme) $('more').open = true;

  // The buttons and hints leave the picture after a while with no input.
  let stirred = performance.now();
  const stir = () => { stirred = performance.now(); document.body.classList.remove('idle'); };
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(type, stir, { passive: true });

  function size() {
    const ratio = Math.min(devicePixelRatio || 1, quality.dpr);
    const width = Math.max(2, Math.round(innerWidth * ratio));
    const height = Math.max(2, Math.round(innerHeight * ratio));
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    renderer.resize(width, height, renderScale);
  }

  let last = performance.now();
  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    fail('A placa de vídeo reiniciou. Recarregando…');
    // Extremo asked too much of it: start again in Ultra and say why.
    if (extreme) setTimeout(() => reload({ q: 'ultra', lost: '1' }), 1500);
  });
  const spikes = [];
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  document.addEventListener('visibilitychange', () => { sound.pause(document.hidden || paused); last = performance.now(); });

  function frame(now) {
    requestAnimationFrame(frame);
    if (lost) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    const frameMs = now - last;
    last = now;
    if (ready && !document.hidden) spikes.push([now, frameMs]);
    while (spikes.length && now - spikes[0][0] > 5000) spikes.shift();
    engine.pace?.(frameMs);
    size();
    frames += 1;
    if (now - fpsAt > 500) { fps = frames * 1000 / (now - fpsAt); frames = 0; fpsAt = now; }
    readPad(dt);
    const axis = (plus, minus) => (keys.has(plus) ? 1 : 0) - (keys.has(minus) ? 1 : 0);
    move.right += axis('KeyD', 'KeyA') * dt * 0.7;
    move.forward += axis('KeyW', 'KeyS') * dt * 0.7;
    move.yaw += axis('ArrowLeft', 'ArrowRight') * dt * 1.6;
    move.pitch += axis('ArrowUp', 'ArrowDown') * dt * 1.1;
    move.zoom *= Math.exp(axis('KeyX', 'KeyZ') * dt * 1.2);
    target = clamp(target + axis('KeyE', 'KeyQ') * dt * 0.4, 0, 1);
    if (!ready) return;

    const scale = paused ? 0 : slow ? 0.3 : 1;
    const moving = !paused && Math.abs(target - gate) > 0.004;
    gate += clamp(target - gate, -GATE_SPEED * dt * scale, GATE_SPEED * dt * scale);
    // The first opening takes the camera along with the water.
    if (!opened && gate > 0.02) { opened = true; if (!query.has('view')) command(0, 6); }
    if (scale) engine.advance(dt * scale, gate);

    // The spray keeps the pace of the water, also when the water runs slow.
    const sceneDt = dt * scale * engine.info.speed;
    scene.time += sceneDt;
    scene.step = sceneDt;
    const distance = scene.camera.length ? Math.hypot(scene.camera[16] - 60, scene.camera[18] - 55) : 40;
    const pan = clamp(distance, 6, 80);
    input.view.set([sceneDt, dt, aspect(), quality.rich, move.yaw, move.pitch, move.zoom, move.right * pan, move.forward * pan, 16]);
    move.yaw = move.pitch = move.right = move.forward = 0;
    move.zoom = 1;
    wasm.valley_frame(world, ...input.args, ...engine.state.args, ...engine.extra.args, ...engine.bed.args, ...drops.args, ...fall.args, ...bodies.args, ...tiles.args, ...camera.args, ...info.args);
    const [count, fallRows, bodyCount, tileCount, mode, front, energy, gateDistance, fallDistance] = info.view;
    dropCount = count;
    cameraMode = mode;
    scene.camera.set(camera.view);
    scene.bodies.set(bodies.view);
    scene.bodyCount = bodyCount;
    scene.gate = gate;
    renderer.tiles(tiles.view, tileCount);
    renderer.fall(fall.view, fallRows);
    renderer.drops(drops.view, count);
    renderer.render(scene);
    sound.update({
      gateFlow: engine.info.gateFlow * (paused ? 0 : 1), fallFlow: engine.info.fallFlow * (paused ? 0 : 1),
      energy: paused ? 0 : energy, gateDistance, fallDistance, height: scene.camera[17] - 10, moving,
    });
    $('reticle').hidden = !(rockMode || device === 'pad');
    panel(now);
    if (now - stirred > 5000 && !document.activeElement?.closest('nav')) document.body.classList.add('idle');
    window.valley.front = front;
  }

  window.valley = {
    front: 0,
    get ready() { return ready; },
    get idle() { return engine.idle; },
    get fps() { return fps; },
    get soundRunning() { return sound.running; },
    get info() { return { ...engine.info, particles: renderer.particles, worst: Math.max(0, ...spikes.map((s) => s[1])), gate, drops: dropCount, mode: cameraMode, quality: qualityName, nx: quality.nx, workers: quality.workers, renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER), error: gl.getError() }; },
    press,
    open(value) { target = value; },
    // For the comparison with the solver of the workers.
    // The gate opens by the same rule as in tools/run.mjs, one step at a time, from a fresh start.
    compare(seconds) {
      const { gpu } = engine;
      gpu.reset();
      const steps = Math.round(seconds / gpu.dt);
      for (let n = 1; n <= steps; n++) {
        const open = Math.min(1, n * gpu.dt / 3.3);
        gpu.advance(1, open, open);
      }
      const state = gpu.readState();
      const h = new Float32Array(gpu.nx * gpu.nz);
      for (let c = 0; c < h.length; c++) h[c] = state[c * 4];
      const bytes = new Uint8Array(h.buffer);
      let text = '';
      for (let k = 0; k < bytes.length; k += 32768) text += String.fromCharCode(...bytes.subarray(k, k + 32768));
      return btoa(text);
    },
    command,
    addRock: (x, z) => addRock([x, z]),
    drop: (kind, x, z) => command(3 + kind, x, z),
    look(x, z, yaw, pitch, dist) { command(7, x, z); command(8, yaw, pitch); command(9, dist); },
  };
  size();
  requestAnimationFrame(frame);
  return undefined;
}

// Let the loading line paint before the valley is built.
requestAnimationFrame(() => setTimeout(start, 0));
