// Mouse, keyboard, touch and gamepad into one input record. The last device used names the hints.
/* global THEME */

const BTN = { A: 1, B: 2, X: 4, Y: 8, LB: 16, RB: 32, START: 64, BACK: 128, UP: 256, DOWN: 512, LEFT: 1024, RIGHT: 2048 };
const PAD_ORDER = ['A', 'B', 'X', 'Y', 'LB', 'RB', null, null, 'BACK', 'START', null, null, 'UP', 'DOWN', 'LEFT', 'RIGHT'];
const DEAD = 0.18;

// eslint-disable-next-line no-unused-vars
function createInput(canvas, { onDevice, onFirst }) {
  const axes = { lx: [['KeyA'], ['KeyD']], ly: [['KeyS'], ['KeyW']], rx: [['ArrowLeft'], ['ArrowRight']], ry: [['ArrowDown'], ['ArrowUp']], lt: [[], ['KeyQ']], rt: [[], ['KeyE']], ...THEME.axes };
  const keys = { Space: 'A', KeyR: 'Y', KeyF: 'X', KeyG: 'B', Digit1: 'LB', Digit2: 'RB', KeyP: 'START', Escape: 'START', ...THEME.keys };
  const down = new Set();
  const state = { x: 0, y: 0, x2: 0, y2: 0, pointer: false, alt: false, pressed: false, released: false, touches: 0, wheel: 0, device: matchMedia('(pointer: coarse)').matches ? 2 : 0, hit: 0, dx: 0, dy: 0 };
  const touchButtons = new Map(); // pointer id -> element
  const pointers = new Map();
  let padIndex = -1;
  let previousPad = 0;
  let started = false;

  const first = () => { if (!started) { started = true; onFirst?.(); } };
  const device = (d) => { if (state.device !== d) { state.device = d; onDevice?.(d); } };
  const place = (event) => {
    const r = canvas.getBoundingClientRect();
    return [((event.clientX - r.left) / r.width) * 2 - 1, 1 - ((event.clientY - r.top) / r.height) * 2];
  };

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) return;
    // A focused button keeps Enter and Space for itself.
    if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
    first();
    device(0);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (!e.repeat && keys[e.code]) state.hit |= BTN[keys[e.code]];
    down.add(e.code);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); pointers.clear(); state.pointer = false; state.alt = false; });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    first();
    device(e.pointerType === 'touch' ? 2 : 0);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, place(e));
    if (e.button === 2) { state.alt = true; return; }
    if (pointers.size === 1) {
      [state.x, state.y] = place(e);
      state.pointer = true;
      state.pressed = true;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const at = place(e);
    if (e.pointerType === 'mouse') { device(0); if (!pointers.size) [state.x, state.y] = at; }
    if (!pointers.has(e.pointerId)) return;
    const old = pointers.get(e.pointerId);
    pointers.set(e.pointerId, at);
    const ids = [...pointers.keys()];
    if (ids[0] === e.pointerId) { state.dx += at[0] - old[0]; state.dy += at[1] - old[1]; [state.x, state.y] = at; }
  });
  const up = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (e.button === 2) state.alt = false;
    if (!pointers.size) { if (state.pointer) state.released = true; state.pointer = false; state.alt = false; }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); device(0); state.wheel += Math.sign(e.deltaY); }, { passive: false });

  // On-screen buttons for touch: data-btn="A" or data-axis="lx:-1".
  for (const el of document.querySelectorAll('[data-btn], [data-axis]')) {
    el.addEventListener('click', (e) => {
      if (e.detail !== 0 || !el.dataset.btn) return;
      first();
      state.hit |= BTN[el.dataset.btn];
    });
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      first();
      if (e.pointerType === 'touch') device(2);
      el.setPointerCapture(e.pointerId);
      touchButtons.set(e.pointerId, el);
      if (el.dataset.btn) state.hit |= BTN[el.dataset.btn];
      el.classList.add('held');
    });
    const off = (e) => { touchButtons.delete(e.pointerId); el.classList.remove('held'); };
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
  }

  // The pad with activity wins; an idle device may sit at index 0.
  function pad() {
    const all = [...(navigator.getGamepads?.() ?? [])].filter(Boolean);
    for (const p of all) {
      if (p.buttons.some((b) => b.pressed || b.value > 0.25) || Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > 0.35 || Math.hypot(p.axes[2] ?? 0, p.axes[3] ?? 0) > 0.35) {
        padIndex = p.index;
        device(1);
        first();
        break;
      }
    }
    return all.find((p) => p.index === padIndex) ?? null;
  }

  const stick = (x, y) => {
    const l = Math.hypot(x, y);
    if (l < DEAD) return [0, 0];
    const k = Math.min(1, (l - DEAD) / (1 - DEAD)) / l;
    return [x * k, y * k];
  };

  return {
    state,
    pad: () => (state.device === 1 ? pad() : null),
    read(dt, aspect) {
      let held = 0;
      for (const code of down) if (keys[code]) held |= BTN[keys[code]];
      const value = {};
      for (const [name, [neg, pos]] of Object.entries(axes)) value[name] = (pos.some((k) => down.has(k)) ? 1 : 0) - (neg.some((k) => down.has(k)) ? 1 : 0);
      for (const el of touchButtons.values()) {
        if (el.dataset.btn) held |= BTN[el.dataset.btn];
        if (el.dataset.axis) { const [name, v] = el.dataset.axis.split(':'); value[name] = Number(v); }
      }
      const p = pad();
      if (p) {
        const [lx, ly] = stick(p.axes[0] ?? 0, p.axes[1] ?? 0);
        const [rx, ry] = stick(p.axes[2] ?? 0, p.axes[3] ?? 0);
        if (lx || ly) { value.lx = lx; value.ly = -ly; }
        if (rx || ry) { value.rx = rx; value.ry = -ry; }
        const trigger = (i) => Math.max(0, ((p.buttons[i]?.value ?? 0) - 0.05) / 0.95);
        value.lt = Math.max(value.lt, trigger(6));
        value.rt = Math.max(value.rt, trigger(7));
        let now = 0;
        PAD_ORDER.forEach((name, i) => { if (name && p.buttons[i]?.pressed) now |= BTN[name]; });
        state.hit |= now & ~previousPad;
        previousPad = now;
        held |= now;
      }
      const flags = (state.pointer ? 1 : 0) | (state.pressed ? 2 : 0) | (state.released ? 4 : 0) | (state.alt ? 8 : 0);
      const second = [...pointers.values()][1] ?? [0, 0];
      const out = [dt, state.x, state.y, flags, value.lx, value.ly, value.rx, value.ry, value.lt, value.rt, held, state.hit, state.wheel, aspect, state.device, second[0], second[1], pointers.size, state.dx, state.dy, 0, 0, 0, 0];
      return out;
    },
    // One-shot values clear only when the simulation took them.
    consume() { state.pressed = false; state.released = false; state.hit = 0; state.wheel = 0; state.dx = 0; state.dy = 0; },
    rumble(strength, ms) {
      if (state.device !== 1) return;
      const actuator = pad()?.vibrationActuator;
      if (actuator?.playEffect) actuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.7) }).catch(() => {});
    },
  };
}
