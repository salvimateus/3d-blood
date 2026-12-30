// Bridge of the page: reads input, talks to the worker and draws.
/* global SHADERS, WORKER, createHairRenderer, createAudio */
const $ = (selector) => document.querySelector(selector);
const canvas = $('canvas');
const status = $('[role="status"]');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const small = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 500;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const manual = query.has('t');

const fail = (message) => {
  status.textContent = message;
  status.hidden = false;
};

const COLOR_NAMES = ['Preto', 'Castanho escuro', 'Castanho claro', 'Loiro', 'Ruivo', 'Rosa', 'Azul petróleo'];
const SWATCHES = ['#1d1a1a', '#47301f', '#7c5534', '#d8b475', '#a4481f', '#c9567f', '#1f7f8d'];
const HINTS = {
  mouse: 'Arraste no cabelo para pentear, no fundo para girar. Botão direito: secador. WASD move a cabeça, Espaço sacode, X muda o corte, C a cor, R reinicia.',
  touch: 'Toque no cabelo para pentear ou secar. Arraste no fundo para girar, use dois dedos para aproximar.',
  pad: 'Analógicos: cabeça e câmera. RT pente, LT secador (o analógico direito move a mão). A sacode, X corte, B cor, Y reinicia, Menu pausa.',
};

const ui = {
  style: Math.min(2, Math.max(0, Math.round(number('style', 0)))),
  color: Math.min(6, Math.max(0, Math.round(number('color', 1)))),
  wind: number('wind', 0),
  // Where the wind goes, as an angle around the head.
  windDirection: (number('winddir', -12) * Math.PI) / 180,
  stiffness: number('stiffness', 0.5),
  slow: number('slow', 0) === 1,
  guides: number('guides_on', 0) === 1,
  compare: number('compare', 0) === 1,
  tool: 1,
  strands: number('strands', small ? 34000 : 110000),
  paused: false,
};
const guideCount = Math.max(4, Math.min(4096, Math.round(number('guides', small ? 480 : 1200) / 4) * 4));
const once = { shake: false, reset: false };
const keys = new Set();
const pointers = new Map();
const pointer = { x: 0, y: 0, tool: 0, orbitX: 0, orbitY: 0, zoom: 0, pinch: 0 };
const pad = { x: 0, y: 0, previous: [], active: false, lx: 0, ly: 0, tool: 0 };

const audio = createAudio();
let device = small ? 'touch' : 'mouse';
function use(next) {
  if (device === next && $('#hint').textContent) return;
  device = next;
  $('#hint').textContent = HINTS[next];
}
use(device);

// ---- Controls of the page.
const press = (button, value) => button.setAttribute('aria-pressed', String(value));
const styleButtons = [...$('#styles').children];
const colorButtons = COLOR_NAMES.map((name, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.style.background = SWATCHES[i];
  b.title = name;
  b.setAttribute('aria-label', name);
  $('#colors').append(b);
  return b;
});
function refresh() {
  styleButtons.forEach((b, i) => press(b, i === ui.style));
  colorButtons.forEach((b, i) => press(b, i === ui.color));
  press($('#comb'), ui.tool === 1);
  press($('#dryer'), ui.tool === 2);
  press($('#slow'), ui.slow);
  press($('#guides'), ui.guides);
  press($('#compare'), ui.compare);
  $('#compare-note').hidden = !ui.compare;
  $('#wind').value = ui.wind;
  $('#stiffness').value = ui.stiffness;
  $('#count').value = ui.strands;
  $('#wind-value').textContent = `${Math.round(ui.wind * 100)}%`;
  $('#stiffness-value').textContent = `${Math.round(ui.stiffness * 100)}%`;
  $('#count-value').textContent = Math.round(ui.strands).toLocaleString('pt-BR');
}
const shake = () => {
  once.shake = true;
  audio.shake();
  actuator?.playEffect?.('dual-rumble', { duration: 900, strongMagnitude: 0.45, weakMagnitude: 0.3 })?.catch(() => {});
};
const act = (change) => {
  change();
  audio.click();
  refresh();
};
styleButtons.forEach((b, i) => b.addEventListener('click', () => act(() => { ui.style = i; })));
colorButtons.forEach((b, i) => b.addEventListener('click', () => act(() => { ui.color = i; })));
$('#shake').addEventListener('click', shake);
$('#comb').addEventListener('click', () => act(() => { ui.tool = 1; }));
$('#dryer').addEventListener('click', () => act(() => { ui.tool = 2; }));
$('#reset').addEventListener('click', () => act(reset));
for (const name of ['slow', 'guides', 'compare']) $(`#${name}`).addEventListener('click', () => act(() => { ui[name] = !ui[name]; }));
$('#sound').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  press(e.currentTarget, on);
  audio.mute(!on);
});
for (const [id, key] of [['wind', 'wind'], ['stiffness', 'stiffness'], ['count', 'strands']]) {
  $(`#${id}`).addEventListener('input', (e) => {
    ui[key] = +e.target.value;
    refresh();
  });
}
function reset() {
  once.reset = true;
  ui.wind = 0;
  ui.stiffness = 0.5;
  ui.slow = false;
  ui.compare = false;
}
if (small) $('#settings').open = false;
if (query.get('ui') === '0') for (const e of ['h1', '#hint', '#settings', '#choices', '#wip']) $(e)?.toggleAttribute('hidden', true);

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, button, summary') && (e.code === 'Space' || e.code === 'Enter')) return;
  audio.start();
  use('mouse');
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) shake(); }
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyX') act(() => { ui.style = (ui.style + 1) % 3; });
  if (e.code === 'KeyC' || e.code === 'KeyB') act(() => { ui.color = (ui.color + 1) % 7; });
  if (e.code === 'KeyR' || e.code === 'KeyY') act(reset);
  if (e.code === 'KeyG') act(() => { ui.guides = !ui.guides; });
  if (e.code === 'KeyP') ui.paused = !ui.paused;
});
addEventListener('keyup', (e) => keys.delete(e.code));
// A touch only unlocks sound when the finger lifts.
addEventListener('pointerup', () => audio.start());
addEventListener('blur', () => keys.clear());

// ---- Pointer: the hair takes the tool, the empty area turns the camera.
let latest = null;
function overHair(px, py) {
  if (!latest) return false;
  const { guides, uniforms: m } = latest;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const reach = small ? 28 : 16;
  for (let i = 0; i < guides.length; i += 4) {
    const x = guides[i];
    const y = guides[i + 1];
    const z = guides[i + 2];
    const q = m[3] * x + m[7] * y + m[11] * z + m[15];
    const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) * 0.5 * w;
    const sy = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) * 0.5 * h;
    if (Math.abs(sx - px) < reach && Math.abs(sy - py) < reach) return true;
  }
  return false;
}
const aim = (x, y) => {
  pointer.x = (x / canvas.clientWidth) * 2 - 1;
  pointer.y = 1 - (y / canvas.clientHeight) * 2;
};
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') audio.start();
  use(e.pointerType === 'touch' ? 'touch' : 'mouse');
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  aim(e.clientX, e.clientY);
  if (pointers.size === 2) {
    pointer.tool = 0;
    pointer.grab = null;
    const [a, b] = [...pointers.values()];
    pointer.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    return;
  }
  if (e.button === 2) pointer.tool = 2;
  else pointer.tool = overHair(e.clientX, e.clientY) ? ui.tool : 0;
  pointer.grab = pointer.tool ? 'tool' : 'orbit';
});
canvas.addEventListener('pointermove', (e) => {
  aim(e.clientX, e.clientY);
  const at = pointers.get(e.pointerId);
  if (!at) return;
  const dx = e.clientX - at.x;
  const dy = e.clientY - at.y;
  at.x = e.clientX;
  at.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pointer.pinch > 0) pointer.zoom += pointer.pinch / Math.max(d, 1) - 1;
    pointer.pinch = d;
  } else if (pointer.grab === 'orbit') {
    pointer.orbitX += (dx / canvas.clientWidth) * 4.5;
    pointer.orbitY += (dy / canvas.clientHeight) * 3;
  }
});
const release = (e) => {
  pointers.delete(e.pointerId);
  if (!pointers.size) {
    pointer.tool = 0;
    pointer.grab = null;
  }
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  pointer.zoom += Math.max(-0.2, Math.min(0.2, e.deltaY * 0.0012));
}, { passive: false });

// ---- Controller.
const stick = (x, y) => {
  const r = Math.hypot(x, y);
  if (r < 0.18) return [0, 0];
  const k = Math.min(1, (r - 0.18) / 0.8) / r;
  return [x * k, y * k];
};
// A system can list idle or virtual devices beside the real controller, also at index 0. The one
// in use is the one that showed activity last: a change of a value counts, not its size, because a
// device can rest away from zero.
const seen = new Map();
let chosen = null;
let actuator = null;
function pick(pads) {
  const connected = pads.filter((p) => p && p.connected);
  for (const device of connected) {
    const values = [...device.axes, ...device.buttons.map((b) => b.value)];
    const before = seen.get(device.index);
    const moved = before ? values.some((v, i) => Math.abs(v - before[i]) > 0.3) : chosen === null && device.buttons.some((b) => b.pressed);
    if (moved) chosen = device.index;
    seen.set(device.index, values);
  }
  if (!connected.some((p) => p.index === chosen)) chosen = null;
  return connected.find((p) => p.index === chosen) ?? connected.find((p) => p.mapping === 'standard') ?? connected[0] ?? null;
}

// The standard mapping. Xbox controllers on Linux can come without it.
function readPad(device) {
  const button = (i) => device.buttons[i] ?? { pressed: false, value: 0 };
  const axis = (i) => device.axes[i] ?? 0;
  if (device.mapping !== 'standard' && device.axes.length >= 6 && /xbox|x-box|045e/i.test(device.id)) {
    const trigger = (i) => {
      const value = (axis(i) + 1) / 2;
      return { pressed: value > 0.35, value };
    };
    const cross = (pressed) => ({ pressed, value: +pressed });
    return {
      axes: [axis(0), axis(1), axis(3), axis(4)],
      buttons: [button(0), button(1), button(2), button(3), button(4), button(5), trigger(2), trigger(5), button(6), button(7),
        button(9), button(10), cross(axis(7) < -0.5), cross(axis(7) > 0.5), cross(axis(6) < -0.5), cross(axis(6) > 0.5)],
    };
  }
  return { axes: [...device.axes], buttons: [...device.buttons] };
}

function poll(dt) {
  const device = pick([...(navigator.getGamepads?.() ?? [])]);
  actuator = device?.vibrationActuator ?? null;
  pad.lx = 0;
  pad.ly = 0;
  pad.tool = 0;
  if (!device) {
    pad.previous = [];
    return;
  }
  const gamepad = readPad(device);
  const value = (i) => gamepad.buttons[i]?.value ?? 0;
  const down = gamepad.buttons.map((b) => b.pressed);
  const [lx, ly] = stick(gamepad.axes[0] ?? 0, gamepad.axes[1] ?? 0);
  const [rx, ry] = stick(gamepad.axes[2] ?? 0, gamepad.axes[3] ?? 0);
  const rt = value(7);
  const lt = value(6);
  if (lx || ly || rx || ry || rt > 0.1 || lt > 0.1 || down.some(Boolean)) use('pad');
  pad.lx = lx;
  pad.ly = ly;
  const edge = (i) => down[i] && !pad.previous[i];
  if (edge(0)) shake();
  if (edge(2)) act(() => { ui.style = (ui.style + 1) % 3; });
  if (edge(1)) act(() => { ui.color = (ui.color + 1) % 7; });
  if (edge(3)) act(reset);
  if (edge(9)) ui.paused = !ui.paused;
  if (rt > 0.15 || lt > 0.15) {
    pad.tool = lt > rt ? 2 : 1;
    pad.x = Math.max(-1, Math.min(1, pad.x + rx * dt * 1.3));
    pad.y = Math.max(-1, Math.min(1, pad.y - ry * dt * 1.3));
  } else {
    pointer.orbitX += rx * dt * 2.4;
    pointer.orbitY += ry * dt * 1.6;
  }
  pad.previous = down;
}
addEventListener('gamepadconnected', () => use('pad'));

// ---- Graphics.
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
  fail('Este navegador não tem WebGL2 com texturas de ponto flutuante.');
  throw new Error('WebGL2 unavailable');
}
gl.getExtension('OES_texture_float_linear');
const samples = Math.min(small ? 4 : 8, gl.getParameter(gl.MAX_SAMPLES));

let worker;
let busy = false;
let hair;
let programs;
let mesh;
let target = null;

function resize() {
  const ratio = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.25);
  const budget = small ? 1.3e6 : 2.6e6;
  const scale = Math.min(ratio, Math.sqrt(budget / Math.max(1, innerWidth * innerHeight)));
  const width = Math.max(1, Math.round(innerWidth * scale));
  const height = Math.max(1, Math.round(innerHeight * scale));
  if (target && canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
  if (target) {
    gl.deleteFramebuffer(target.multi);
    gl.deleteFramebuffer(target.single);
    gl.deleteRenderbuffer(target.color);
    gl.deleteRenderbuffer(target.depth);
    gl.deleteTexture(target.texture);
  }
  const buffer = (format) => {
    const b = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, b);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
    return b;
  };
  const color = buffer(gl.RGBA16F);
  const depth = buffer(gl.DEPTH_COMPONENT24);
  const multi = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, multi);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const single = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, single);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  target = { multi, single, color, depth, texture, width, height };
}

/// The level of detail of the paper: fewer and wider strands, then fewer vertices, with distance.
function detail(u) {
  const size = 0.30;
  const alpha = 500;
  const L = Math.min(1, (size * canvas.height) / (u[72] * u[51] * alpha));
  const curly = u[52] > 0.002;
  const base = curly ? 48 : 32;
  let segments = base;
  let morph = Math.max(0, Math.min(1, (0.66 - L) / 0.16));
  if (L <= 0.5) {
    segments = base / 2;
    morph = 0;
  }
  return {
    L,
    count: Math.max(1000, Math.ceil(ui.strands * L)),
    widthScale: 1 / L,
    // Fewer strands are wider, so that they cover as much as the full count.
    fill: Math.max(1, Math.min(3.5, (110000 / ui.strands) ** 0.85)),
    segments,
    morph,
    shadowCount: small ? 12000 : 34000,
  };
}

/// What the shaders need of the state of the last step.
function view() {
  const u = latest.uniforms;
  return {
    viewProjection: u.subarray(0, 16),
    eye: u.subarray(16, 19),
    rotation: u.subarray(20, 29),
    position: u.subarray(29, 32),
    light: u.subarray(32, 48),
    styles: u.subarray(48, 51),
    look: u.subarray(52, 61),
    color: u.subarray(61, 64),
    key: u.subarray(76, 79),
    pixel: u[51] / canvas.height,
    parting: u.subarray(82, 84),
    wind: u[84],
  };
}

// ---- A check of the drawn hair against the skin, for the tests of the demo.
let skin = null;

/// Trilinear distance to the nearest field of the buffer, as src/hair/field.blood lays it out.
function skinDistance(x, y, z, head) {
  let best = 1;
  let at = 1;
  for (let f = 0; f < skin[0]; f++) {
    const cell = skin[at + 3];
    const nx = skin[at + 4];
    const ny = skin[at + 5];
    const nz = skin[at + 6];
    let px = x;
    let py = y;
    let pz = z;
    if (skin[at + 7] < 0.5) {
      const qx = x - head[9];
      const qy = y - head[10];
      const qz = z - head[11];
      px = qx * head[0] + qy * head[1] + qz * head[2];
      py = qx * head[3] + qy * head[4] + qz * head[5];
      pz = qx * head[6] + qy * head[7] + qz * head[8];
    }
    const gx = (px - skin[at]) / cell;
    const gy = (py - skin[at + 1]) / cell;
    const gz = (pz - skin[at + 2]) / cell;
    if (gx >= 0 && gy >= 0 && gz >= 0 && gx < nx - 1 && gy < ny - 1 && gz < nz - 1) {
      const ix = gx | 0;
      const iy = gy | 0;
      const iz = gz | 0;
      const fx = gx - ix;
      const fy = gy - iy;
      const fz = gz - iz;
      const b = at + 8 + (iz * ny + iy) * nx + ix;
      const row = (o) => (skin[o] + (skin[o + 1] - skin[o]) * fx);
      const low = row(b) + (row(b + nx) - row(b)) * fy;
      const high = row(b + nx * ny) + (row(b + nx * ny + nx) - row(b + nx * ny)) * fy;
      best = Math.min(best, low + (high - low) * fz);
    }
    at += 8 + nx * ny * nz;
  }
  return best;
}

/// Points of the guides and of `strands` render strands deeper than 0.5 mm inside the skin.
function inside(strands = 20000) {
  render();
  const head = latest.uniforms.subarray(20, 32);
  const { points, vertices } = hair.capture(view(), latest.look, strands);
  let render_inside = 0;
  let render_total = 0;
  let deepest = 0;
  for (let s = 0; s < strands; s++) {
    // The first points sit on the scalp by construction.
    for (let v = 4; v < vertices; v += 2) {
      const o = (s * vertices + v) * 3;
      const d = skinDistance(points[o], points[o + 1], points[o + 2], head);
      render_total++;
      if (d < -0.0005) render_inside++;
      deepest = Math.min(deepest, d);
    }
  }
  let guides = 0;
  let guideDeepest = 0;
  const g = latest.guides;
  for (let i = 0; i < g.length; i += 4) {
    if ((i / 4) % 20 < 2) continue;
    const d = skinDistance(g[i], g[i + 1], g[i + 2], head);
    if (d < -0.0005) guides++;
    guideDeepest = Math.min(guideDeepest, d);
  }
  // Points in front of the face, between the brows and the chin: how much hair crosses it.
  let face = 0;
  for (let s = 0; s < strands; s++) {
    for (let v = 4; v < vertices; v += 2) {
      const o = (s * vertices + v) * 3;
      const qx = points[o] - head[9];
      const qy = points[o + 1] - head[10];
      const qz = points[o + 2] - head[11];
      const x = qx * head[0] + qy * head[1] + qz * head[2];
      const y = qx * head[3] + qy * head[4] + qz * head[5];
      const z = qx * head[6] + qy * head[7] + qz * head[8];
      if (Math.abs(x) < 0.045 && y > -0.085 && y < 0.035 && z > 0.05) face++;
    }
  }
  return { renderInside: render_inside, renderTotal: render_total, renderDeepest: deepest, guides, guideDeepest, face };
}

function render() {
  if (!latest || !hair) return;
  resize();
  const u = latest.uniforms;
  const frame = view();
  const look = detail(u);
  latest.look = look;
  const bust = (p, matrix) => {
    gl.useProgram(p);
    gl.uniformMatrix4fv(p.at('u_viewProjection'), false, matrix);
    gl.uniformMatrix3fv(p.at('u_headRotation'), false, frame.rotation);
    gl.uniform3fv(p.at('u_headPosition'), frame.position);
    gl.bindVertexArray(mesh.array);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  };
  hair.setGuides(latest.guides, latest.guides.length / 4 / 20);
  hair.shadows(frame, look, () => bust(programs.bustDepth, frame.light));

  gl.bindFramebuffer(gl.FRAMEBUFFER, target.multi);
  gl.viewport(0, 0, target.width, target.height);
  gl.depthMask(true);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(programs.background);
  gl.uniform1f(programs.background.at('u_aspect'), target.width / target.height);
  gl.uniform1f(programs.background.at('u_turn'), Math.sin(u[81]));
  gl.bindVertexArray(programs.empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);

  const p = programs.bust;
  gl.useProgram(p);
  hair.bindShadows(p, frame);
  gl.uniform3fv(p.at('u_eye'), frame.eye);
  gl.uniform3fv(p.at('u_key'), frame.key);
  gl.uniform3fv(p.at('u_color'), frame.color);
  gl.uniform1f(p.at('u_part'), u[50] < 0.5 ? frame.parting[0] : frame.parting[1]);
  bust(p, frame.viewProjection);

  if (query.get('hair') !== '0') hair.draw(frame, look);
  if (ui.guides) hair.drawGuides(frame);

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.multi);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.single);
  gl.blitFramebuffer(0, 0, target.width, target.height, 0, 0, target.width, target.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(programs.post);
  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D, target.texture);
  gl.uniform1i(programs.post.at('u_scene'), 6);
  gl.bindVertexArray(programs.empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- Input of one frame, in the order of hair.demo.
let yawPending = query.has('yaw') ? 0.28 - (number('yaw', 0) * Math.PI) / 180 : 0;
let pitchPending = query.has('pitch') ? (number('pitch', 0) * Math.PI) / 180 - 0.06 : 0;
let zoomPending = query.has('zoom') ? 1 / number('zoom', 1) - 1 : 0;
let overrides = {};

function input(dt, frozen) {
  const axis = (minus, plus) => (keys.has(plus) ? 1 : 0) - (keys.has(minus) ? 1 : 0);
  const values = new Float32Array(24);
  let tool = pointer.tool;
  let x = pointer.x;
  let y = pointer.y;
  if (keys.has('KeyF')) tool = 2;
  if (pad.tool) {
    tool = pad.tool;
    x = pad.x;
    y = pad.y;
  }
  const calm = reduced.matches ? 0.5 : 1;
  values[0] = dt;
  values[1] = Math.max(-1, Math.min(1, axis('KeyA', 'KeyD') + pad.lx)) * calm;
  values[2] = Math.max(-1, Math.min(1, axis('KeyW', 'KeyS') + pad.ly)) * calm;
  values[3] = pointer.orbitX + yawPending;
  values[4] = pointer.orbitY + pitchPending;
  values[5] = tool;
  values[6] = x;
  values[7] = y;
  values[8] = once.shake ? 1 : 0;
  values[9] = ui.style;
  values[10] = ui.color;
  values[11] = once.reset ? 1 : 0;
  values[12] = ui.wind;
  values[13] = ui.stiffness;
  values[14] = ui.slow ? 1 : 0;
  values[15] = ui.compare ? 1 : 0;
  values[16] = pointer.zoom + zoomPending;
  values[17] = canvas.width / canvas.height;
  values[18] = axis('KeyQ', 'KeyE');
  values[19] = frozen ? 1 : 0;
  values[20] = manual ? 1 : 0;
  values[21] = ui.windDirection;
  for (const [i, v] of Object.entries(overrides)) values[+i] = v;
  Object.assign(once, { shake: false, reset: false });
  Object.assign(pointer, { orbitX: 0, orbitY: 0, zoom: 0 });
  yawPending = 0;
  pitchPending = 0;
  zoomPending = 0;
  return values;
}

// ---- Loop.
let waiting = null;
let physics = 0;
let fps = 60;
let last = performance.now();
let sent = performance.now();
let shown = 0;

function send(values) {
  busy = true;
  worker.postMessage({ type: 'frame', input: values }, [values.buffer]);
}

function stats() {
  const u = latest.uniforms;
  const n = (v, d = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  $('#s-method').textContent = ui.compare ? 'Massa-mola simples' : 'Massa-mola aumentada';
  $('#s-guides').textContent = guideCount.toLocaleString('pt-BR');
  $('#s-strands').textContent = latest.look.count.toLocaleString('pt-BR');
  $('#s-physics').textContent = `${n(physics)} ms`;
  $('#s-fps').textContent = n(fps, 0);
  $('#s-stretch').textContent = `${n(u[68])}%`;
  $('#s-sag').textContent = `${n(u[70])} cm`;
  $('#s-kept').textContent = `${n(u[71], 0)}%`;
}

function tick(now) {
  requestAnimationFrame(tick);
  if (document.hidden) return;
  const elapsed = (now - last) / 1000;
  last = now;
  fps += (1 / Math.max(elapsed, 1e-3) - fps) * 0.04;
  poll(Math.min(elapsed, 0.05));
  if (!busy) {
    const dt = Math.min((now - sent) / 1000, 0.05);
    sent = now;
    send(input(ui.paused ? 0 : dt, ui.paused));
  }
  render();
  const hand = $('#cursor');
  hand.style.display = pad.tool ? 'flex' : 'none';
  if (pad.tool) {
    hand.style.left = `${((pad.x + 1) / 2) * 100}%`;
    hand.style.top = `${((1 - pad.y) / 2) * 100}%`;
    hand.textContent = pad.tool === 2 ? 'ar' : 'pente';
  }
  if (latest && now - shown > 250) {
    shown = now;
    stats();
  }
  const tool = latest?.uniforms[67] ?? 0;
  audio.update(tool === 3, tool === 2 ? Math.hypot(pointer.x - (pointer.px ?? pointer.x), pointer.y - (pointer.py ?? pointer.y)) * 30 : 0, ui.wind);
  pointer.px = pointer.x;
  pointer.py = pointer.y;
}

const step = (values) => new Promise((resolve) => {
  waiting = resolve;
  send(values);
});

// Deterministic stepping for screenshots: ?t=SECONDS, then window.hairDebug.advance.
async function advance(seconds, patch = {}, shakeAt = -1) {
  overrides = patch;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    if (i === shakeAt) once.shake = true;
    await step(input(1 / 60, false));
  }
  render();
  stats();
  gl.finish();
  return Array.from(latest.uniforms.subarray(68, 75));
}

function start() {
  const url = URL.createObjectURL(new Blob([`const WASM = ${JSON.stringify(WASM)};\n${WORKER}`], { type: 'text/javascript' }));
  worker = new Worker(url);
  worker.onerror = (e) => fail(`A simulação falhou: ${e.message}`);
  worker.onmessage = async ({ data }) => {
    if (data.type === 'error') {
      console.error(data.message);
      fail('A simulação falhou.');
    } else if (data.type === 'ready') {
      hair = createHairRenderer(gl, SHADERS, data);
      hair.setGroom(data.roots, data.maps);
      skin = data.skin;
      hair.setSkin(skin);
      programs = {
        bust: hair.program('bust.vert', 'bust.frag'),
        bustDepth: hair.program('bust.vert', 'depth.frag'),
        background: hair.program('screen.vert', 'background.frag'),
        post: hair.program('screen.vert', 'post.frag'),
        empty: gl.createVertexArray(),
      };
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data.mesh.verts, gl.STATIC_DRAW);
      [[0, 0], [1, 3], [2, 6]].forEach(([location, offset]) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 36, offset * 4);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.mesh.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      mesh = { array, count: data.mesh.indices.length };
      resize();
      await step(input(0, false));
      if (manual) {
        const shakeAt = query.has('shake') ? Math.round(number('shake', 0) * 60) : -1;
        await advance(number('t', 0), {}, shakeAt);
        status.hidden = true;
      } else {
        status.hidden = true;
        requestAnimationFrame(tick);
      }
    } else {
      latest = data;
      physics += (data.ms - physics) * (physics ? 0.05 : 1);
      busy = false;
      waiting?.();
      waiting = null;
    }
  };
  worker.postMessage({ type: 'init', guides: guideCount, cell: small ? 0.0032 : 0.0024 });
}

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  fail('O contexto gráfico foi perdido. Recarregue a página.');
});

window.hairDebug = {
  advance,
  inside,
  capture: (strands) => {
    render();
    return hair.capture(view(), latest.look, strands);
  },
  ui,
  refresh,
  renderer: () => {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  },
  state: () => ({ fps, physics, samples, size: [canvas.width, canvas.height], look: latest?.look, uniforms: latest && Array.from(latest.uniforms.subarray(68, 83)) }),
  // Draws the last state `frames` times and returns the milliseconds per frame on the GPU.
  cost(frames = 40) {
    const pixel = new Uint8Array(4);
    render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const began = performance.now();
    for (let i = 0; i < frames; i++) render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return (performance.now() - began) / frames;
  },
};

refresh();
start();
