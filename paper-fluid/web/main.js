// The thin bridge: reads input, keeps the workers in step, places the meshes and asks for the draw.
/* global WASM, SIM_WORKER, MESH_WORKER, loadFluid, createRenderer, createSound */
const $ = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas');
const status = document.querySelector('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const BOX = [1.5, 0, 0.875];
const MAX_DPR = 1.5;
const MAX_PIXELS = 2560 * 1440;
const LIQUIDS = {
  water: { viscosity: 0, absorb: [2.1, 0.55, 0.34], scatter: [0.01, 0.2, 0.26], ior: 1.33, ripple: 1, foam: 1 },
  oil: { viscosity: 0.015, absorb: [0.35, 0.9, 5.0], scatter: [0.36, 0.25, 0.02], ior: 1.47, ripple: 0.35, foam: 0.25 },
  honey: { viscosity: 0.5, absorb: [2.2, 7.0, 20.0], scatter: [0.42, 0.13, 0.004], ior: 1.49, ripple: 0.08, foam: 0 },
};
const settings = {
  scene: number('scene', 0),
  mode: number('mode', 0),
  depth: number('depth', 0.45),
  liquid: LIQUIDS[query.get('liquid')] ? query.get('liquid') : 'water',
  gravity: number('gravity', 1),
  slow: number('slow', 1),
  rate: number('rate', 30),
  method: number('method', 0),
  points: query.has('points'),
};

function fail(message) {
  status.textContent = message;
  status.hidden = false;
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: query.has('shot') });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir a água.');

  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const fluid = loadFluid(bytes);
  const models = [...Array(17).keys()].map((id) => fluid.model(id));
  const camera = fluid.camera();
  const outside = fluid.outside();
  let renderer;
  try {
    renderer = createRenderer(gl, models, BOX);
  } catch (error) {
    console.error(error);
    return fail('Não foi possível preparar os gráficos neste navegador.');
  }
  const sound = createSound();

  const worker = (source) => new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  const simulator = worker(SIM_WORKER);
  const mesher = worker(MESH_WORKER);
  mesher.postMessage({ type: 'start', bytes });

  // --- input -------------------------------------------------------------
  const values = new Float32Array(fluid.inputs);
  const view = { yaw: (number('yaw', 0) * Math.PI) / 180, pitch: (number('pitch', 38) * Math.PI) / 180, zoom: number('zoom', 1) };
  const keys = new Set();
  const held = { cannon: false, tilt: false };
  const pulses = { wave: false, drop: false, gate: false, drain: false, pump: false };
  let focus = 0;
  const pointers = new Map();
  const stick = { x: 0, y: 0, id: null };
  let pointer = null;
  let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  let pad = null;
  let padButtons = [];
  let paused = false;
  let lost = false;
  let epoch = 0;
  let mode = 0;

  const HINTS = {
    keys: 'WASD: barco · F: canhão · T: inclinar · Espaço: onda · X: soltar · B: represa · G: ralo · H: bomba · Y: reiniciar · arraste a água ou os brinquedos · botão direito: câmera',
    pad: 'Analógico esquerdo: barco · direito: câmera · RT: canhão · LT: inclinar · LB: ralo · RB: bomba · A: onda · X: soltar · B: represa · Y: reiniciar · Menu: pausa',
    touch: 'Alavanca: barco · um dedo: mexer na água · dois dedos: câmera',
  };
  function use(kind) {
    device = kind;
    $('hint').textContent = HINTS[kind];
    $('touch').hidden = kind !== 'touch';
  }
  use(device);
  if (device === 'keys' && !navigator.getGamepads?.().some(Boolean)) $('hint').textContent += ' · com controle: aperte um botão';

  function load() {
    epoch += 1;
    previous = null;
    current = null;
    mode = settings.mode;
    simulator.postMessage({ type: 'load', scene: settings.scene, depth: settings.depth, mission: settings.mode === 1, epoch });
  }
  function press(name) {
    if (name === 'reset') load();
    else pulses[name] = true;
  }
  function togglePause() {
    paused = !paused;
    $('pause').setAttribute('aria-pressed', String(paused));
    $('pause').textContent = paused ? 'Continuar' : 'Pausar';
    simulator.postMessage({ type: 'pause', value: paused || document.hidden });
  }

  const PRESS = { Space: 'wave', KeyX: 'drop', KeyB: 'gate', KeyG: 'drain', KeyH: 'pump', KeyY: 'reset', KeyR: 'reset' };
  addEventListener('keydown', (e) => {
    sound.start();
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
    use('keys');
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
    else if (e.code === 'KeyM') $('mute').click();
    else if (PRESS[e.code] && !e.repeat) press(PRESS[e.code]);
    keys.add(e.code);
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const clip = (e) => [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2];
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    sound.start();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    use(e.pointerType === 'touch' ? 'touch' : 'keys');
    if (pointers.size === 1) pointer = { id: e.pointerId, orbit: e.button !== 0, clip: clip(e), age: 0 };
    else pointer = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX;
      p.y = e.clientY;
      const after = Math.hypot(a.x - b.x, a.y - b.y);
      if (before > 0 && after > 0) view.zoom *= before / after;
      view.yaw -= dx * 0.003;
      view.pitch += dy * 0.003;
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (!pointer || pointer.id !== e.pointerId) return;
    pointer.clip = clip(e);
    if (pointer.orbit) {
      view.yaw -= dx * 0.006;
      view.pitch += dy * 0.005;
    }
  });
  const lift = (e) => {
    pointers.delete(e.pointerId);
    if (pointer?.id === e.pointerId) pointer = null;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoom *= Math.exp(e.deltaY * 0.001);
  }, { passive: false });

  const knob = (e) => {
    const r = $('stick').getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2);
    let y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.max(Math.hypot(x, y), 1);
    stick.x = x / l;
    stick.y = y / l;
    $('knob').style.transform = `translate(${stick.x * 2}rem, ${stick.y * 2}rem)`;
  };
  $('stick').addEventListener('pointerdown', (e) => { sound.start(); stick.id = e.pointerId; $('stick').setPointerCapture(e.pointerId); knob(e); });
  $('stick').addEventListener('pointermove', (e) => { if (stick.id === e.pointerId) knob(e); });
  const centre = () => { stick.id = null; stick.x = stick.y = 0; $('knob').style.transform = ''; };
  $('stick').addEventListener('pointerup', centre);
  $('stick').addEventListener('pointercancel', centre);
  for (const button of document.querySelectorAll('[data-hold]')) {
    const set = (on) => () => { sound.start(); held[button.dataset.hold] = on; };
    button.addEventListener('pointerdown', set(true));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, set(false));
  }
  for (const button of document.querySelectorAll('[data-press]')) button.addEventListener('click', () => { sound.start(); press(button.dataset.press); });

  $('menu').addEventListener('click', () => {
    $('panel').hidden = !$('panel').hidden;
    $('menu').setAttribute('aria-expanded', String(!$('panel').hidden));
  });
  $('pause').addEventListener('click', togglePause);
  $('mute').addEventListener('click', () => {
    sound.start();
    const muted = sound.toggle();
    $('mute').setAttribute('aria-pressed', String(muted));
    $('mute').textContent = muted ? 'Som: mudo' : 'Som: ligado';
  });
  $('reset').addEventListener('click', load);
  for (const id of ['scene', 'mode', 'depth', 'liquid', 'gravity', 'slow', 'rate', 'method']) {
    const field = $(id);
    field.value = String(settings[id]);
    field.addEventListener('change', () => {
      settings[id] = id === 'liquid' ? field.value : +field.value;
      if (id === 'scene' || id === 'mode' || id === 'depth') load();
    });
  }
  $('points').setAttribute('aria-pressed', String(settings.points));
  $('points').addEventListener('click', () => {
    settings.points = !settings.points;
    $('points').setAttribute('aria-pressed', String(settings.points));
  });

  const dead = (x, y) => {
    const l = Math.hypot(x, y);
    if (l < 0.16) return [0, 0];
    const k = Math.min(1, (l - 0.16) / 0.84) / l;
    return [x * k, y * k];
  };
  // A system can list virtual devices at any index. The controller in use is the last one that the player moved.
  // A change counts, not a size, because a device can rest away from zero.
  const rest = new Map();
  let chosen = null;
  const activePad = () => {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
    for (const index of rest.keys()) {
      if (pads.some((p) => p.index === index)) continue;
      rest.delete(index);
      if (chosen === index) chosen = null;
    }
    for (const device of pads) {
      const values = [...device.axes, ...device.buttons.map((b) => b.value)];
      const before = rest.get(device.index);
      if (before && !values.some((v, i) => Math.abs(v - before[i]) > 0.3)) continue;
      if (before) chosen = device.index;
      rest.set(device.index, values);
    }
    return pads.find((p) => p.index === chosen) ?? pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
  };
  // The standard layout. Xbox controllers on Linux can come without the mapping.
  const currentPad = () => {
    const source = activePad();
    if (!source || source.mapping === 'standard' || source.axes.length < 6 || !/xbox|x-box|045e/i.test(source.id)) return source;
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
  function readPad(dt) {
    pad = currentPad();
    if (!pad) return { steer: 0, throttle: 0, cannon: 0, tilt: 0 };
    const [steer, forward] = dead(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const [lookX, lookY] = dead(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    const value = (i) => pad.buttons[i]?.value ?? 0;
    const down = pad.buttons.map((b) => b.pressed);
    const hit = (i) => down[i] && !padButtons[i];
    if (hit(0)) press('wave');
    if (hit(2)) press('drop');
    if (hit(1)) press('gate');
    if (hit(3)) press('reset');
    if (hit(4)) press('drain');
    if (hit(5)) press('pump');
    if (hit(9)) togglePause();
    padButtons = down;
    if (steer || forward || lookX || lookY || down.some(Boolean)) use('pad');
    view.yaw -= lookX * dt * 2.2;
    view.pitch += lookY * dt * 1.5;
    return { steer, throttle: -forward, cannon: value(7), tilt: value(6) };
  }
  const rumble = (strength) => {
    if (device === 'touch') navigator.vibrate?.(Math.round(20 + strength * 40));
    pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 140, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.6) }).catch(() => {});
  };

  // --- states and meshes ------------------------------------------------
  let previous = null;
  let current = null;
  let arrived = 0;
  let renderTime = 0;
  let meshBusy = false;
  let meshAsked = null;
  let shown = null;
  let lastMeshed = -1;
  const timing = { physics: 0, surface: 0, frames: 0, fps: 0, since: performance.now() };
  let lastRumble = 0;

  simulator.onmessage = ({ data }) => {
    if (data.type !== 'state' || data.epoch !== epoch) return;
    previous = current && current.bodies.length === data.bodies.length ? current : data;
    current = data;
    arrived = performance.now();
    timing.physics = timing.physics ? timing.physics * 0.9 + data.stepTime * 0.1 : data.stepTime;
    mesher.postMessage({ type: 'particles', particles: data.particles.slice(), count: data.count });
    renderer.setState(data);
    const h = data.hud;
    if (h[11] > 0.9 && arrived - lastRumble > 250) { lastRumble = arrived; rumble(Math.min(1, h[11] * 0.35)); }
    if (h[10] > 500 && arrived - lastRumble > 500) { lastRumble = arrived; rumble(Math.min(0.6, h[10] * 0.0004)); }
  };
  mesher.onmessage = ({ data }) => {
    meshBusy = false;
    if (!meshAsked || data.id !== meshAsked.id) return;
    timing.surface = timing.surface ? timing.surface * 0.9 + data.time * 0.1 : data.time;
    renderer.setSurface(data);
    shown = meshAsked;
    window.__demo.meshes += 1;
  };
  for (const w of [simulator, mesher]) w.onerror = (e) => { console.error(e.message); fail('A simulação parou. Recarregue a página.'); };

  // --- frame -----------------------------------------------------------
  const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const multiply = (a, b) => {
    const out = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return out;
  };
  const place = (x, y, z, q = [0, 0, 0, 1]) => {
    const [a, b, c, w] = q;
    return [
      1 - 2 * (b * b + c * c), 2 * (a * b + c * w), 2 * (a * c - b * w), 0,
      2 * (a * b - c * w), 1 - 2 * (a * a + c * c), 2 * (b * c + a * w), 0,
      2 * (a * c + b * w), 2 * (b * c - a * w), 1 - 2 * (a * a + b * b), 0,
      x - BOX[0], y, z - BOX[2], 1,
    ];
  };
  const rigid = (m) => [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0,
    -(m[0] * m[12] + m[1] * m[13] + m[2] * m[14]), -(m[4] * m[12] + m[5] * m[13] + m[6] * m[14]), -(m[8] * m[12] + m[9] * m[13] + m[10] * m[14]), 1];

  function items(tank, alpha) {
    const list = [{ mesh: 10, matrix: identity(), scale: [1, 1, 1] }, { mesh: 5, matrix: tank, scale: [1, 1, 1] }];
    const add = (mesh, local, scale = [1, 1, 1]) => list.push({ mesh, matrix: multiply(tank, local), scale });
    const a = previous.bodies;
    const b = current.bodies;
    for (let o = 0; o < b.length; o += 12) {
      const at = (k) => a[o + k] + (b[o + k] - a[o + k]) * alpha;
      const sign = a[o + 4] * b[o + 4] + a[o + 5] * b[o + 5] + a[o + 6] * b[o + 6] + a[o + 7] * b[o + 7] < 0 ? -1 : 1;
      const q = [4, 5, 6, 7].map((k) => a[o + k] * sign + (b[o + k] - a[o + k] * sign) * alpha);
      const l = Math.hypot(...q) || 1;
      add(b[o], place(at(1), at(2), at(3), q.map((v) => v / l)));
    }
    const s = current.obstacles;
    for (let o = 0; o < s.length; o += 8) {
      const [x, y, z, hx, hy, hz, radius] = s.subarray(o, o + 7);
      // A raised gate has left the tank.
      if (y - hy > 0.9) continue;
      if (radius > 0) add(6, place(x, y, z), [radius, hy, radius]);
      else add(7, place(x, y, z), [hx, hy, hz]);
    }
    // The drain, the tub below it and the pipe of the pump.
    add(11, place(2.3, 0.118, 1.75));
    list.push({ mesh: 14, matrix: identity(), scale: [1, 1, 1] });
    add(15, place(1.5, 0, 0.875));
    if (pose) {
      add(12, place(pose[0], pose[1], pose[2], [pose[3], pose[4], pose[5], pose[6]]));
      for (let i = 7; i < 34; i += 3) add(13, place(pose[i], pose[i + 1], pose[i + 2]));
    }
    // What overflowed lies on the floor, four millimetres deep.
    const spilled = current.hud[31];
    if (spilled > 0.001) {
      const radius = Math.min(1.3, Math.sqrt(spilled / (Math.PI * 0.06)));
      list.push({ mesh: 16, matrix: place(2.08, -1.377, 2.49), scale: [radius, 1, radius] });
    }
    // The spout that feeds the ledge.
    if (settings.scene === 3) add(7, place(0.035, 0.96, BOX[2]), [0.035, 0.07, 0.42]);
    // The port: a flag on the frame and a line of buoys on the water.
    if (settings.scene !== 1) {
      add(8, place(2.96, 0.72, 0.04));
      const bob = settings.depth + 0.005;
      for (let i = 0; i < 6; i++) add(9, place(2.46 + i * 0.1, bob + Math.sin(performance.now() * 0.002 + i) * 0.004, 0.64));
    }
    return list;
  }

  let last = performance.now();
  let shake = 0;
  let pose = null;
  function frame(now) {
    if (lost) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    timing.frames += 1;
    if (now - timing.since > 500) {
      timing.fps = (timing.frames * 1000) / (now - timing.since);
      timing.frames = 0;
      timing.since = now;
    }

    const gamepad = readPad(dt);
    const key = (...codes) => codes.some((c) => keys.has(c));
    const throttle = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 0.6 : 0) - stick.y + gamepad.throttle;
    const steer = (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x + gamepad.steer;
    const cannon = Math.max(key('KeyF', 'ShiftLeft', 'ShiftRight') || held.cannon ? 1 : 0, gamepad.cannon);
    const tilt = Math.max(key('KeyT') || held.tilt ? 1 : 0, gamepad.tilt);
    view.pitch = Math.min(1.45, Math.max(0.12, view.pitch));
    view.zoom = Math.min(1.5, Math.max(0.35, view.zoom));
    view.yaw = Math.max(-1.5, Math.min(1.5, view.yaw));

    const scale = Math.min(MAX_DPR, devicePixelRatio || 1);
    const fit = Math.min(1, Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight * scale * scale)));
    const width = Math.max(1, Math.round(innerWidth * scale * fit));
    const height = Math.max(1, Math.round(innerHeight * scale * fit));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ready = current && previous;
    const h = ready ? current.hud : null;
    // The hud and the tilt come from the last state; the view follows it smoothly.
    shake = Math.max(shake * 0.9, h ? Math.max(0, h[11] - 0.8) : 0);
    const tiltX = h ? previous.hud[22] : 0;
    const tiltZ = h ? previous.hud[23] : 0;
    // Show the past step: interpolation between the last two states.
    const interval = ready ? current.dt / settings.slow : 1;
    const alpha = ready ? Math.min(1, Math.max(0, (now - arrived) / 1000 / interval)) : 1;
    const out = camera([
      view.yaw, view.pitch, view.zoom, width / height,
      tiltX + (h ? (h[22] - tiltX) * alpha : 0), tiltZ + (h ? (h[23] - tiltZ) * alpha : 0),
      pointer?.clip[0] ?? 0, pointer?.clip[1] ?? 0, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : shake,
      focus,
    ]);
    focus += ((h && (h[24] > 0.5 || h[32] > 0.5) ? 1 : 0) - focus) * Math.min(1, dt * 2.5);

    // A first touch on water or a toy belongs to the simulation; on nothing, it turns the camera.
    if (pointer && !pointer.orbit && h) {
      pointer.age += dt;
      if (pointer.age > 0.2 && h[21] === 0 && pointers.size === 1) pointer.orbit = true;
    }
    const stirring = pointer && !pointer.orbit;
    values.set([
      Math.max(-0.6, Math.min(1, throttle)), Math.max(-1, Math.min(1, steer)), cannon, tilt, 0,
      pulses.wave ? 1 : 0, pulses.drop ? 1 : 0, pulses.gate || number('gate', 0) ? 1 : 0, 0,
      stirring ? 1 : 0, out[65], out[66], out[67], out[68], out[69], out[70],
      1 / settings.rate, settings.method, LIQUIDS[settings.liquid].viscosity, settings.gravity,
      0, pulses.drain ? 1 : 0, pulses.pump ? 1 : 0,
    ]);
    simulator.postMessage({ type: 'input', values, speed: settings.slow });
    pulses.wave = pulses.drop = pulses.gate = pulses.drain = pulses.pump = false;

    if (!ready) return;
    renderTime += paused ? 0 : dt * settings.slow;
    const back = current.dt * (1 - alpha);
    if (!meshBusy && (current.serial !== lastMeshed || alpha < 1)) {
      meshBusy = true;
      lastMeshed = current.serial;
      meshAsked = { id: (meshAsked?.id ?? 0) + 1, alpha, serial: current.serial };
      mesher.postMessage({ type: 'build', id: meshAsked.id, back, blend: 0.72 });
    }
    // Toys follow the moment of the surface that is on screen.
    const moment = shown && shown.serial === current.serial ? shown.alpha : shown && shown.serial === current.serial - 1 ? 0 : alpha;
    const tank = [...out.subarray(32, 48)];
    // The jet keeps moving between physics steps.
    const since = alpha * current.dt;
    const beyond = outside(current.jet, [since, renderTime, h[30], h[24], h[25] + since, h[28]]);
    renderer.setOutside(beyond);
    pose = beyond.pose;
    renderer.draw({
      view: out, tank, tankInverse: rigid(tank), items: items(tank, moment), back, time: renderTime,
      liquid: LIQUIDS[settings.liquid], showParticles: settings.points, width, height,
    });
    if (!status.hidden && shown) {
      status.hidden = true;
      window.__demo.ready = true;
    }
    if (timing.frames === 0) panels(h);
    sound.update({ kinetic: paused ? 0 : h[8], splash: paused ? 0 : h[10], impact: h[11], throttle: paused ? 0 : throttle, speed: h[19], cannon: paused ? 0 : cannon, drain: paused ? 0 : h[26] + h[32] * 0.05 });
  }

  const format = new Intl.NumberFormat('pt-BR');
  function panels(h) {
    if (!h) return;
    $('stats').textContent = [
      `Partículas  ${format.format(h[0])}`,
      `Grade       ${h[1]}×${h[2]}×${h[3]}`,
      `Física      ${timing.physics.toFixed(1)} ms`,
      `Superfície  ${timing.surface.toFixed(1)} ms`,
      `Quadros     ${timing.fps.toFixed(0)} fps`,
      `CFL         ${h[12].toFixed(1)}`,
      `Volume      ${h[7] < 0 ? 'enchendo' : `${(h[7] * 100).toFixed(1)}%`}`,
      `Divergência ${h[6].toExponential(0)} /s`,
      `Método      ${['ST-FLIP', 'FLIP', 'APIC'][settings.method]}`,
    ].join('\n');
    const goal = $('goal');
    goal.hidden = mode !== 1;
    if (mode === 1) {
      goal.textContent = h[15] === 1 ? 'Os três patos chegaram ao porto. Você venceu!'
        : h[15] === 2 ? 'A tempestade chegou. Aperte Y para tentar de novo.'
          : `Leve os patos ao porto (bandeira): ${h[13]}/3 · tempestade em ${Math.ceil(h[14])} s`;
    }
  }

  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    simulator.postMessage({ type: 'pause', value: paused || document.hidden });
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    fail('O contexto gráfico foi perdido. Aguardando o navegador restaurar…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(gl, models, BOX);
    if (current) renderer.setState(current);
    lost = false;
    status.hidden = true;
    requestAnimationFrame(frame);
  });

  window.__demo = {
    ready: false,
    meshes: 0,
    view,
    settings,
    get hud() { return current ? [...current.hud] : null; },
    get bodies() { return current ? [...current.bodies] : null; },
    get timing() { return { ...timing }; },
    steps(count) { simulator.postMessage({ type: 'steps', count }); },
    pause(value) { if (paused !== value) togglePause(); },
    load,
  };

  // Query parameters give repeatable pictures: ?warm=steps runs the scene first, ?freeze stops it.
  values[16] = 1 / settings.rate;
  values[17] = settings.method;
  values[18] = LIQUIDS[settings.liquid].viscosity;
  values[19] = settings.gravity;
  const warmInput = values.slice();
  warmInput[7] = number('gate', 0);
  warmInput[0] = number('throttle', 0);
  warmInput[1] = number('steer', 0);
  warmInput[2] = number('cannon', 0);
  warmInput[3] = number('tilt', 0);
  warmInput[21] = number('drain', 0);
  mode = settings.mode;
  paused = query.has('freeze');
  simulator.postMessage({
    type: 'start', bytes, input: values, scene: settings.scene, depth: settings.depth, mission: settings.mode === 1,
    warm: number('warm', 0), warmInput, epoch, paused,
  });
  requestAnimationFrame(frame);
}

start();
