// Collects keyboard, mouse, controller and touch, all at once, into one raw frame of input.
function createInput(canvas, onDevice, onGesture) {
  const keys = new Set();
  const edges = { jump: false, bark: false, restart: false, pause: false, up: false, down: false, accept: false };
  const look = { x: 0, y: 0, zoom: 1 };
  const touch = { x: 0, y: 0, jump: false, crouch: false, bark: false };
  const pad = { x: 0, y: 0, cx: 0, cy: 0, jump: false, crouch: false, sprint: false, held: [] };
  let device = null;
  let drag = null;
  let press = null;
  const use = (name) => {
    if (device !== name) onDevice((device = name));
  };

  const bindings = { KeyE: 'bark', KeyR: 'restart', Escape: 'pause', Space: 'jump' };
  const moves = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'KeyC']);
  addEventListener('keydown', (e) => {
    // A focused button of the interface keeps Space and Enter for itself.
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
    // An open dialog closes on Escape by its own event.
    if (e.code === 'Escape' && document.querySelector('dialog[open]')) return;
    if (!(e.code in bindings) && !moves.has(e.code)) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow') || (e.ctrlKey && e.code !== 'ControlLeft')) e.preventDefault();
    use('keys');
    onGesture();
    if (!e.repeat && bindings[e.code]) edges[bindings[e.code]] = true;
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const release = () => {
    keys.clear();
    drag = null;
    Object.assign(touch, { x: 0, y: 0, jump: false, crouch: false, bark: false });
  };
  addEventListener('blur', release);

  canvas.addEventListener('pointerdown', (e) => {
    onGesture();
    if (e.pointerType !== 'touch') use('keys');
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    press = { x: e.clientX, y: e.clientY, at: e.timeStamp };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === canvas) {
      look.x += e.movementX / innerHeight * 0.6;
      look.y += e.movementY / innerHeight * 0.6;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    look.x += (e.clientX - drag.x) / innerHeight;
    look.y += (e.clientY - drag.y) / innerHeight;
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    const click = press && e.timeStamp - press.at < 300 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6;
    drag = null;
    press = null;
    if (!click || e.pointerType === 'touch') return;
    // The first click takes the pointer; a click with the pointer taken barks.
    if (document.pointerLockElement === canvas) edges.bark = true;
    else {
      edges.bark = true;
      canvas.requestPointerLock?.()?.catch?.(() => {});
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    look.zoom *= Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0012);
  }, { passive: false });

  // Touch: a stick on the left half and three buttons.
  const stick = document.querySelector('.stick');
  const knob = stick.firstElementChild;
  let thumb = null;
  const lean = (e) => {
    const box = stick.getBoundingClientRect();
    const x = (e.clientX - box.left - box.width / 2) / (box.width / 2);
    const y = (e.clientY - box.top - box.height / 2) / (box.height / 2);
    const length = Math.max(Math.hypot(x, y), 1);
    touch.x = x / length;
    touch.y = -y / length;
    knob.style.translate = `${(x / length) * 2.2}rem ${(y / length) * 2.2}rem`;
  };
  stick.addEventListener('pointerdown', (e) => {
    onGesture();
    use('touch');
    thumb = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    lean(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === thumb) lean(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, () => {
      thumb = null;
      touch.x = 0;
      touch.y = 0;
      knob.style.translate = '0 0';
    });
  }
  for (const button of document.querySelectorAll('[data-touch]')) {
    const name = button.dataset.touch;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onGesture();
      use('touch');
      button.setPointerCapture(e.pointerId);
      touch[name] = true;
      if (name === 'jump' || name === 'bark') edges[name] = true;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, () => {
        touch[name] = false;
      });
    }
  }

  // Standard mapping: A, B, X, Y, the triggers, menu, stick clicks and the D-pad.
  const deadZone = (x, y) => {
    const length = Math.hypot(x, y);
    if (length < 0.18) return [0, 0];
    const k = Math.min((length - 0.18) / 0.77, 1) / length;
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
  function readPad() {
    const gamepad = currentPad();
    if (!gamepad) {
      Object.assign(pad, { x: 0, y: 0, cx: 0, cy: 0, jump: false, crouch: false, sprint: false, held: [] });
      return;
    }
    const down = gamepad.buttons.map((b) => b.pressed || b.value > 0.4);
    const hit = (i) => down[i] && !pad.held[i];
    [pad.x, pad.y] = deadZone(gamepad.axes[0] ?? 0, gamepad.axes[1] ?? 0);
    [pad.cx, pad.cy] = deadZone(gamepad.axes[2] ?? 0, gamepad.axes[3] ?? 0);
    if (down.some(Boolean) || pad.x || pad.y || pad.cx || pad.cy) use('pad');
    if (down.some((d, i) => d && !pad.held[i])) onGesture();
    if (hit(0)) edges.jump = edges.accept = true;
    if (hit(2)) edges.bark = true;
    if (hit(3)) edges.restart = true;
    if (hit(9)) edges.pause = true;
    if (hit(12) || (pad.y < -0.6 && !pad.stickUp)) edges.up = true;
    if (hit(13) || (pad.y > 0.6 && !pad.stickDown)) edges.down = true;
    pad.stickUp = pad.y < -0.6;
    pad.stickDown = pad.y > 0.6;
    pad.jump = down[0];
    pad.crouch = down[1];
    pad.sprint = down[7] || down[10];
    pad.held = down;
  }
  addEventListener('gamepadconnected', () => use('pad'));
  addEventListener('gamepaddisconnected', () => use('keys'));

  const any = (...codes) => codes.some((c) => keys.has(c));
  return {
    release,
    vibrate(strong, weak, duration) {
      const gamepad = currentPad();
      if (device === 'pad' && gamepad?.vibrationActuator?.playEffect) {
        gamepad.vibrationActuator.playEffect('dual-rumble', { strongMagnitude: strong, weakMagnitude: weak, duration }).catch(() => {});
      }
    },
    read() {
      readPad();
      let x = Number(any('KeyD', 'ArrowRight')) - Number(any('KeyA', 'ArrowLeft'));
      let y = Number(any('KeyW', 'ArrowUp')) - Number(any('KeyS', 'ArrowDown'));
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      x += pad.x + touch.x;
      y += -pad.y + touch.y;
      const total = Math.max(Math.hypot(x, y), 1);
      const frame = {
        x: x / total,
        y: y / total,
        lookX: look.x,
        lookY: look.y,
        zoom: look.zoom,
        stickX: pad.cx,
        stickY: pad.cy,
        jumpHeld: keys.has('Space') || pad.jump || touch.jump,
        crouch: any('KeyC', 'ControlLeft', 'ControlRight') || pad.crouch || touch.crouch,
        sprint: any('ShiftLeft', 'ShiftRight') || pad.sprint,
        ...edges,
      };
      look.x = look.y = 0;
      look.zoom = 1;
      for (const key of Object.keys(edges)) edges[key] = false;
      return frame;
    },
  };
}
