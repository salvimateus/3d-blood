// Reads the controller, the keyboard with mouse, and touch. A press is held until a control step takes it.
const DEAD_ZONE = 0.16;

function radial(x, y) {
  const length = Math.hypot(x, y);
  if (length < DEAD_ZONE) return [0, 0];
  const scaled = Math.min((length - DEAD_ZONE) / (1 - DEAD_ZONE), 1) / length;
  return [x * scaled, y * scaled];
}

// A system can list virtual devices beside the real controller, also at index 0. The controller in use is the one
// that the player moved last: a change of a value counts, not its size, because a device can rest away from zero.
function createPadPicker() {
  const seen = new Map();
  let chosen = null;
  return (pads) => {
    const connected = pads.filter((p) => p && p.connected);
    for (const pad of connected) {
      const values = [...pad.axes, ...pad.buttons.map((b) => b.value)];
      const before = seen.get(pad.index);
      if (before && values.some((v, i) => Math.abs(v - before[i]) > 0.3)) chosen = pad.index;
      seen.set(pad.index, values);
    }
    return connected.find((p) => p.index === chosen) ?? connected.find((p) => p.mapping === 'standard') ?? connected[0] ?? null;
  };
}

// The standard mapping: sticks, buttons and the two triggers. Xbox controllers on Linux can come without it.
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

function createInput(canvas, actions) {
  const pick = createPadPicker();
  let actuator = null;
  const keys = new Set();
  const pressed = { jump: false, crouch: false, punch: false, kick: false, limp: false, throw: false };
  // Held, not pressed: the crouch.
  let squat = false;
  let padSquat = false;
  const look = { x: 0, y: 0, zoom: 1 };
  const touch = { x: 0, y: 0, run: false };
  let device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
  let buttons = [];
  let drag = null;
  let ray = null;
  let pad = null;

  const use = (name) => {
    if (device !== name) {
      device = name;
      actions.device(name);
    }
  };

  const bindings = { Space: 'jump', KeyX: 'crouch', KeyJ: 'punch', KeyK: 'kick', KeyB: 'limp', KeyF: 'throw' };
  const commands = { KeyG: 'record', KeyT: 'replay', KeyE: 'export', KeyC: 'free' };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // A focused control keeps its own keys.
    if (e.target instanceof Element && e.target.matches('button, select, input') && (e.code === 'Space' || e.code === 'Enter')) return;
    use('keyboard');
    actions.gesture();
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (bindings[e.code]) pressed[bindings[e.code]] = true;
    if (commands[e.code]) actions.film(commands[e.code]);
    if (e.code === 'KeyR') actions.restart();
    if (e.code === 'KeyP' || e.code === 'Escape') actions.pause();
    if (e.code === 'KeyM') actions.mute();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    use(e.pointerType === 'touch' ? 'touch' : 'keyboard');
    actions.gesture();
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0 };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.travel += Math.hypot(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    look.x -= dx * 0.006;
    look.y += dy * 0.004;
  });
  const release = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.travel < 8) actions.click(e.clientX, e.clientY);
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    look.zoom *= Math.exp(e.deltaY * 0.001);
  }, { passive: false });

  // Touch stick and buttons.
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
    touch.y = y;
    touch.run = Math.hypot(x, y) > 0.92;
    knob.style.translate = `${x * box.width * 0.3}px ${y * box.height * 0.3}px`;
  };
  const rest = () => {
    touch.x = 0;
    touch.y = 0;
    touch.run = false;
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
  for (const button of document.querySelectorAll('[data-press]')) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      actions.gesture();
      pressed[button.dataset.press] = true;
      if (button.dataset.press === 'crouch') {
        squat = true;
        button.setPointerCapture(e.pointerId);
      }
    });
    for (const up of ['pointerup', 'pointercancel']) button.addEventListener(up, () => {
      if (button.dataset.press === 'crouch') squat = false;
    });
    button.addEventListener('click', (e) => {
      // Keyboard activation has no pointer event.
      if (e.detail === 0) pressed[button.dataset.press] = true;
    });
  }

  window.addEventListener('gamepadconnected', () => {
    use('gamepad');
    actions.connected(true);
  });
  window.addEventListener('gamepaddisconnected', () => actions.connected(false));

  // Stick, keys and touch: right, forward and whether to run.
  const movement = () => {
    let x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    let y = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (!x && !y && (touch.x || touch.y)) {
      x = touch.x;
      y = -touch.y;
      run = touch.run;
    }
    if (pad) {
      const [lx, ly] = radial(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      if (lx || ly) {
        x = lx;
        y = -ly;
      }
      run ||= (pad.buttons[7]?.value ?? 0) > 0.35;
    }
    return [x, y, run];
  };

  return {
    device: () => device,
    // Called once a frame: the pad has no events for its buttons.
    poll(seconds) {
      const device = pick([...(navigator.getGamepads?.() ?? [])]);
      pad = device && readPad(device);
      padSquat = false;
      actuator = device?.vibrationActuator ?? null;
      if (!pad) {
        buttons = [];
        return;
      }
      const now = pad.buttons.map((b) => b.pressed);
      const hit = (i) => now[i] && !buttons[i];
      const [lx, ly] = radial(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      const [rx, ry] = radial(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      if (lx || ly || rx || ry || now.some(Boolean)) use('gamepad');
      look.x -= rx * seconds * 2.6;
      look.y += ry * seconds * 1.8;
      if (hit(0)) pressed.jump = true;
      if (hit(1)) pressed.limp = true;
      if (hit(2)) pressed.punch = true;
      if (hit(3)) pressed.kick = true;
      if (hit(6)) pressed.crouch = true;
      padSquat = (pad.buttons[6]?.value ?? 0) > 0.35;
      if (hit(4)) pressed.throw = true;
      if (hit(8)) actions.restart();
      if (hit(9)) actions.pause();
      if (hit(12)) actions.film('record');
      if (hit(13)) actions.film('replay');
      if (hit(14)) actions.film('free');
      if (hit(15)) actions.film('export');
      buttons = now;
    },
    // A click becomes a ball along this ray (origin and direction).
    aim(values) {
      ray = values;
    },
    // Fills the input of one control step. With a free camera, movement belongs to the camera.
    take(out, free) {
      const [x, y, run] = free ? [0, 0, false] : movement();
      const crouch = !free && (pressed.crouch || squat || padSquat || keys.has('KeyX'));
      out.set([x, y, run ? 1 : 0, +pressed.jump, +crouch, +pressed.punch, +pressed.limp, ray ? 2 : +pressed.throw]);
      out[14] = +pressed.kick;
      if (ray) out.set(ray, 8);
      ray = null;
      for (const name of Object.keys(pressed)) pressed[name] = false;
    },
    look() {
      const out = [look.x, look.y, look.zoom];
      look.x = 0;
      look.y = 0;
      look.zoom = 1;
      return out;
    },
    // The move of the free camera: forward, side, up.
    pan(seconds) {
      const [x, y, fast] = movement();
      let lift = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyZ') ? 1 : 0);
      if (pad) lift += (pad.buttons[5]?.pressed ? 1 : 0) - (pad.buttons[6]?.value ?? 0);
      const speed = seconds * (fast ? 6 : 2.5);
      return [y * speed, x * speed, lift * speed];
    },
    rumble(strength, milliseconds) {
      actuator?.playEffect?.('dual-rumble', { duration: milliseconds, strongMagnitude: strength, weakMagnitude: strength * 0.6 })
        ?.catch(() => {});
    },
  };
}
