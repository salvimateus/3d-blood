// Reads the mouse, touch, keyboard and controller, and turns them into one input frame for Blood.
const DEAD_ZONE = 0.16;
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

function radial(x, y) {
  const length = Math.hypot(x, y);
  if (length < DEAD_ZONE) return [0, 0];
  const scaled = Math.min((length - DEAD_ZONE) / (1 - DEAD_ZONE), 1) / length;
  return [x * scaled, y * scaled];
}

// The standard mapping. Xbox controllers on Linux can come without it.
function readPad(pad) {
  const button = (i) => pad.buttons[i] ?? { pressed: false, value: 0 };
  const axis = (i) => pad.axes[i] ?? 0;
  if (pad.mapping !== 'standard' && pad.axes.length >= 6 && /xbox|x-box|045e/i.test(pad.id)) {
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
  return { axes: [...pad.axes], buttons: [...pad.buttons] };
}

// A system can list idle or virtual devices beside the real controller, also at index 0. The device in use is the
// one that showed activity last: a button, or a stick outside the dead zone, that also changed.
function createPadPicker() {
  const seen = new Map();
  let chosen = null;
  return (pads) => {
    const connected = pads.filter((p) => p && p.connected);
    const active = [];
    for (const pad of connected) {
      const read = readPad(pad);
      const values = [...read.axes, ...read.buttons.map((b) => b.value)];
      const before = seen.get(pad.index);
      const pressed = read.buttons.some((b) => b.pressed || b.value > 0.3);
      const pushed = Math.hypot(read.axes[0] ?? 0, read.axes[1] ?? 0) > 0.3 || Math.hypot(read.axes[2] ?? 0, read.axes[3] ?? 0) > 0.3;
      const changed = !before || values.some((v, i) => Math.abs(v - before[i]) > 0.12);
      if ((pressed || (before && pushed)) && changed) active.push(pad.index);
      seen.set(pad.index, values);
    }
    if (active.length && !active.includes(chosen)) chosen = active[0];
    if (chosen !== null && !connected.some((p) => p.index === chosen)) chosen = null;
    return connected.find((p) => p.index === chosen) ?? null;
  };
}

// eslint-disable-next-line no-unused-vars
function createInput(canvas, actions) {
  const pick = createPadPicker();
  const keys = new Set();
  const pointers = new Map();
  const aim = { px: -0.75, py: -0.45, yaw: 0, active: false };
  const pulse = { launch: false, ability: false, cycle: false, spawn: false, choose: 0 };
  const camera = { orbit: 0, tilt: 0, zoom: 1 };
  let device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  let actuator = null;
  let buttons = [];
  let drag = null;
  let history = [];
  let usedTrigger = false;
  let tension = 0;
  let pinch = null;

  const use = (name) => {
    if (device === name) return;
    device = name;
    actions.device(name);
  };
  const state = () => actions.state();
  const shoot = () => {
    pulse.launch = true;
    aim.active = false;
    history = [];
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    use(e.pointerType === 'touch' ? 'touch' : 'mouse');
    actions.gesture();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      aim.active = false;
      drag = null;
      pinch = null;
      return;
    }
    const orbit = e.button === 2 || e.button === 1;
    if (!orbit && state().state === 1) pulse.ability = true;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, orbit, aim: !orbit && state().state === 0 };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const now = { gap: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pinch) {
        camera.zoom *= pinch.gap / Math.max(now.gap, 1);
        camera.orbit -= (now.x - pinch.x) * 0.004;
        camera.tilt += (now.y - pinch.y) * 0.003;
      }
      pinch = now;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.orbit) {
      camera.orbit -= (e.clientX - drag.lastX) * 0.004;
      camera.tilt += (e.clientY - drag.lastY) * 0.003;
    } else if (drag.aim) {
      const reach = Math.min(window.innerWidth, window.innerHeight) * 0.26;
      let px = (e.clientX - drag.x) / reach;
      let py = -(e.clientY - drag.y) / reach;
      const length = Math.hypot(px, py);
      if (length > 1) {
        px /= length;
        py /= length;
      }
      aim.px = px;
      aim.py = py;
      aim.active = length > 0.08;
    }
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
  });
  const release = (e) => {
    pointers.delete(e.pointerId);
    pinch = null;
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.aim && aim.active) {
      if (e.type === 'pointerup' && Math.hypot(aim.px, aim.py) > 0.15) shoot();
      else aim.active = false;
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    use('mouse');
    if (drag?.aim) aim.yaw = clamp(aim.yaw + e.deltaY * 0.0005, -0.45, 0.45);
    else camera.zoom *= Math.exp(e.deltaY * 0.001);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // A focused button keeps its own keys.
    if (e.target instanceof Element && e.target.matches('button') && (e.code === 'Space' || e.code === 'Enter')) return;
    use('keyboard');
    actions.gesture();
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (state().state === 1) pulse.ability = true;
      else if (aim.active) shoot();
    }
    const digit = /^(Digit|Numpad)([1-6])$/.exec(e.code);
    if (digit) pulse.choose = +digit[2];
    if (e.code === 'KeyX') pulse.cycle = true;
    if (e.code === 'KeyN') pulse.spawn = true;
    if (e.code === 'KeyR') actions.restart();
    if (e.code === 'KeyV') actions.replay();
    if (e.code === 'KeyM') actions.mute();
    if (e.code === 'KeyP' || e.code === 'Escape') actions.pause();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('gamepadconnected', () => actions.connected(true));
  window.addEventListener('gamepaddisconnected', () => actions.connected(false));

  function keyboard(dt) {
    const axis = (more, less) => (keys.has(more) ? 1 : 0) - (keys.has(less) ? 1 : 0);
    const x = axis('ArrowRight', 'ArrowLeft');
    const y = axis('ArrowUp', 'ArrowDown');
    const depth = axis('KeyE', 'KeyQ');
    camera.orbit += axis('KeyD', 'KeyA') * dt * 1.2;
    camera.tilt += axis('KeyW', 'KeyS') * dt * 0.6;
    if (state().state !== 0 || !(x || y || depth)) return;
    let px = clamp(aim.px + x * dt * 0.7, -1, 1);
    let py = clamp(aim.py + y * dt * 0.7, -1, 1);
    const length = Math.hypot(px, py);
    if (length > 1) {
      px /= length;
      py /= length;
    }
    aim.px = px;
    aim.py = py;
    aim.yaw = clamp(aim.yaw + depth * dt * 0.35, -0.45, 0.45);
    aim.active = true;
  }

  function gamepad(dt, time) {
    const raw = pick([...(navigator.getGamepads?.() ?? [])]);
    const pad = raw && readPad(raw);
    actuator = raw?.vibrationActuator ?? null;
    if (!pad) {
      buttons = [];
      return;
    }
    const now = pad.buttons.map((b) => b.pressed);
    const held = buttons;
    const hit = (i) => now[i] && !held[i];
    const [lx, ly] = radial(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const [rx, ry] = radial(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    const trigger = pad.buttons[7]?.value ?? 0;
    if (lx || ly || rx || ry || trigger > 0.08 || now.some(Boolean)) use('gamepad');
    buttons = now;
    if (actions.menu((hit(13) ? 1 : 0) - (hit(12) ? 1 : 0), hit(0))) {
      if (hit(9)) actions.pause();
      if (hit(1)) actions.back();
      return;
    }
    camera.orbit += rx * dt * 1.4;
    camera.tilt += ry * dt * 0.9;
    camera.zoom *= Math.exp(((now[4] ? 1 : 0) - (now[5] ? 1 : 0)) * dt * 1.1);
    if (hit(9)) actions.pause();
    if (hit(3)) actions.restart();
    if (hit(2)) pulse.cycle = true;
    if (hit(8)) pulse.spawn = true;

    if (state().state !== 0) {
      history = [];
      usedTrigger = false;
      if (hit(0)) pulse.ability = true;
      if (hit(1)) actions.replay();
      return;
    }
    aim.yaw = clamp(aim.yaw + ((now[15] ? 1 : 0) - (now[14] ? 1 : 0)) * dt * 0.35, -0.45, 0.45);
    const tilt = Math.hypot(lx, ly);
    const pulled = trigger > 0.06;
    const aiming = tilt > 0.2 || pulled;
    if (aiming) {
      usedTrigger ||= pulled;
      let dx = lx;
      let dy = -ly;
      let length = tilt;
      if (tilt <= 0.2) {
        dx = aim.px;
        dy = aim.py;
        length = Math.hypot(dx, dy);
      }
      const power = pulled ? trigger : (usedTrigger ? Math.hypot(aim.px, aim.py) : tilt);
      aim.px = dx / length * power;
      aim.py = dy / length * power;
      aim.active = true;
      history.push({ time, px: aim.px, py: aim.py, trigger, tilt });
      while (history.length > 2 && time - history[0].time > 0.25) history.shift();
      tension -= dt;
      if (tension <= 0) {
        tension = 0.1;
        rumble(0.05, 0.1 + power * power * 0.45, 110);
      }
    }
    // Letting go of the trigger shoots; without the trigger, letting go of the stick does.
    const settled = history.find((h) => time - h.time <= 0.14) ?? history[0];
    const strongest = history.reduce((a, b) => (Math.hypot(b.px, b.py) > Math.hypot(a.px, a.py) ? b : a), history[0]);
    const letTrigger = usedTrigger && !pulled && history.some((h) => h.trigger > 0.2);
    const letStick = !usedTrigger && tilt <= 0.2 && history.some((h) => h.tilt > 0.45);
    if (letTrigger || letStick) {
      const best = letStick ? strongest : settled;
      aim.px = best.px;
      aim.py = best.py;
      usedTrigger = false;
      shoot();
    } else if (hit(0) && aim.active) {
      usedTrigger = false;
      shoot();
    } else if (hit(1)) {
      if (aim.active) {
        aim.active = false;
        history = [];
        usedTrigger = false;
      } else actions.replay();
    } else if (!aiming && device === 'gamepad') {
      aim.active = false;
      history = [];
      usedTrigger = false;
    }
  }

  function rumble(strong, weak, duration) {
    actuator?.playEffect?.('dual-rumble', { duration, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) })
      ?.catch(() => {});
  }

  return {
    device: () => device,
    aim: () => aim,
    rumble,
    reset() {
      aim.active = false;
      aim.yaw = 0;
      history = [];
      usedTrigger = false;
      drag = null;
    },
    // Fills the 18 floats of one Blood frame. Presses are taken once.
    take(out, dt, time) {
      gamepad(dt, time);
      keyboard(dt);
      out.set([dt, aim.px, aim.py, aim.yaw, +pulse.launch, +pulse.ability, +pulse.cycle, pulse.choose, camera.orbit, camera.tilt, camera.zoom,
        +pulse.spawn, +aim.active, 0, 0, 0, 1, 0]);
      pulse.launch = pulse.ability = pulse.cycle = pulse.spawn = false;
      pulse.choose = 0;
      camera.orbit = camera.tilt = 0;
      camera.zoom = 1;
    },
  };
}
