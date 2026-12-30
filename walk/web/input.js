// Reads the mouse, touch, keyboard and controller.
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

// The device in use is the one that showed activity last, so that an idle one at index 0 does not win.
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
  const camera = { yaw: 0, pitch: 0, zoom: 1 };
  const act = { throw: null, drop: null };
  const touch = { x: 0, y: 0 };
  let device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  let drag = null;
  let pinch = null;
  let buttons = [];
  let actuator = null;

  const use = (name) => {
    if (device === name) return;
    device = name;
    actions.device(name);
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    use(e.pointerType === 'touch' ? 'touch' : 'mouse');
    actions.gesture();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0, button: e.button };
    else drag = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) camera.zoom *= pinch / Math.max(gap, 1);
      pinch = gap;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    drag.travel += Math.hypot(dx, dy);
    if (drag.travel > 6) {
      camera.yaw -= dx * 0.006;
      camera.pitch += dy * 0.004;
    }
  });
  const release = (e) => {
    pointers.delete(e.pointerId);
    pinch = null;
    if (!drag || drag.id !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.travel <= 6) {
      if (drag.button === 2) act.drop = [e.clientX, e.clientY];
      else act[actions.tool()] = [e.clientX, e.clientY];
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camera.zoom *= Math.exp(e.deltaY * 0.001);
  }, { passive: false });

  // Touch stick.
  const stick = document.getElementById('stick');
  const knob = stick.firstElementChild;
  const steer = (e) => {
    const box = stick.getBoundingClientRect();
    let x = (e.clientX - box.left) / box.width * 2 - 1;
    let y = (e.clientY - box.top) / box.height * 2 - 1;
    const length = Math.max(Math.hypot(x, y), 1);
    x /= length;
    y /= length;
    touch.x = x;
    touch.y = -y;
    knob.style.translate = `${x * box.width * 0.3}px ${y * box.height * 0.3}px`;
  };
  const rest = () => {
    touch.x = 0;
    touch.y = 0;
    knob.style.translate = '0 0';
  };
  stick.addEventListener('pointerdown', (e) => {
    use('touch');
    actions.gesture();
    stick.setPointerCapture(e.pointerId);
    steer(e);
  });
  stick.addEventListener('pointermove', (e) => stick.hasPointerCapture(e.pointerId) && steer(e));
  stick.addEventListener('pointerup', rest);
  stick.addEventListener('pointercancel', rest);

  const center = () => [window.innerWidth / 2, window.innerHeight / 2];
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.matches('button, input') && (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow'))) return;
    use('keyboard');
    actions.gesture();
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    const digit = /^(Digit|Numpad)([1-5])$/.exec(e.code);
    if (digit) actions.choose(+digit[2] - 1);
    if (e.code === 'Space') act.throw = center();
    if (e.code === 'KeyE') act.drop = center();
    if (e.code === 'KeyR') actions.restart();
    if (e.code === 'KeyV') actions.toggle('inside');
    if (e.code === 'KeyG') actions.toggle('crowd');
    if (e.code === 'KeyM') actions.toggle('mute');
    if (e.code === 'KeyP' || e.code === 'Escape') actions.toggle('pause');
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('gamepadconnected', () => actions.connected(true));
  window.addEventListener('gamepaddisconnected', () => actions.connected(false));

  function gamepad(dt) {
    const raw = pick([...(navigator.getGamepads?.() ?? [])]);
    const pad = raw && readPad(raw);
    actuator = raw?.vibrationActuator ?? null;
    if (!pad) {
      buttons = [];
      return [0, 0, false];
    }
    const now = pad.buttons.map((b) => b.pressed);
    const held = buttons;
    const hit = (i) => now[i] && !held[i];
    const [lx, ly] = radial(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const [rx, ry] = radial(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    if (lx || ly || rx || ry || now.some(Boolean)) use('gamepad');
    buttons = now;
    camera.yaw -= rx * dt * 2.4;
    camera.pitch += ry * dt * 1.6;
    camera.zoom *= Math.exp(((now[10] ? 1 : 0) - (now[11] ? 1 : 0)) * dt);
    if (hit(0) || hit(7)) act.throw = center();
    if (hit(1)) act.drop = center();
    if (hit(2)) actions.next();
    if (hit(3)) actions.restart();
    if (hit(4)) actions.slide('leg', -0.1);
    if (hit(5)) actions.slide('leg', 0.1);
    if (hit(12)) actions.slide('pairs', 1);
    if (hit(13)) actions.slide('pairs', -1);
    if (hit(14)) actions.slide('speed', -0.1);
    if (hit(15)) actions.slide('speed', 0.1);
    if (hit(8)) actions.toggle('inside');
    if (hit(9)) actions.toggle('pause');
    return [lx, -ly, now[6] || Math.hypot(lx, ly) > 0.97];
  }

  return {
    device: () => device,
    rumble(strength, duration) {
      actuator?.playEffect?.('dual-rumble', { duration, strongMagnitude: clamp(strength, 0, 1), weakMagnitude: clamp(strength * 0.6, 0, 1) })
        ?.catch(() => {});
    },
    // The movement, the camera and the presses of one frame.
    take(dt) {
      const [px, py, fast] = gamepad(dt);
      const axis = (more, less) => (keys.has(more) || keys.has(less) ? (keys.has(more) ? 1 : 0) - (keys.has(less) ? 1 : 0) : 0);
      let x = axis('KeyD', 'KeyA') || axis('ArrowRight', 'ArrowLeft') || px || touch.x;
      let y = axis('KeyW', 'KeyS') || axis('ArrowUp', 'ArrowDown') || py || touch.y;
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      const out = { x, y, run: keys.has('ShiftLeft') || keys.has('ShiftRight') || fast, yaw: camera.yaw, pitch: camera.pitch, zoom: camera.zoom, throw: act.throw, drop: act.drop };
      camera.yaw = camera.pitch = 0;
      camera.zoom = 1;
      act.throw = act.drop = null;
      return out;
    },
  };
}
