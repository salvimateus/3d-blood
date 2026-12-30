// Keyboard, mouse, controller and touch, all at once, into one frame of game input.
function createInput(canvas, onDevice, onGesture, onMenu) {
  const keys = new Set();
  const pressed = { jump: false, dash: false, spit: false, checkpoint: false };
  const look = { x: 0, y: 0, zoom: 0 };
  const touch = { x: 0, y: 0, jump: false, dash: false, spit: false, flat: false, aim: false };
  let held = [];
  let device = null;
  let drag = null;
  let mouseSpit = false;
  let mouseAim = false;
  const use = (name) => {
    if (device !== name) onDevice((device = name));
  };
  const known = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyR', 'Escape', 'KeyM']);

  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
    if (e.code === 'Escape' && document.querySelector('dialog[open]')) return;
    if (!known.has(e.code)) return;
    e.preventDefault();
    use('keys');
    onGesture();
    if (!e.repeat) {
      if (e.code === 'Space') pressed.jump = true;
      if (e.code.startsWith('Shift')) pressed.dash = true;
      if (e.code === 'KeyR') pressed.checkpoint = true;
      if (e.code === 'Escape') onMenu();
      if (e.code === 'KeyM') onMenu('mute');
    }
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const release = () => {
    keys.clear();
    drag = null;
    mouseAim = mouseSpit = false;
    Object.assign(touch, { x: 0, y: 0, jump: false, dash: false, spit: false, flat: false, aim: false });
  };
  addEventListener('blur', release);
  addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    onGesture();
    if (e.pointerType === 'touch') {
      use('touch');
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    use('keys');
    canvas.focus();
    if (e.button === 2) mouseAim = true;
    else if (e.button === 0) {
      if (document.pointerLockElement === canvas || mouseAim) pressed.spit = true;
      else canvas.requestPointerLock?.()?.catch?.(() => {});
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === canvas) {
      look.x += (e.movementX / innerHeight) * 2.2;
      look.y += (e.movementY / innerHeight) * 1.8;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    look.x += ((e.clientX - drag.x) / innerHeight) * 3;
    look.y += ((e.clientY - drag.y) / innerHeight) * 2.4;
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  addEventListener('pointerup', (e) => {
    if (e.button === 2) mouseAim = false;
    if (drag && drag.id === e.pointerId) drag = null;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    look.zoom += Math.max(-200, Math.min(200, e.deltaY)) * 0.0008;
  }, { passive: false });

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
    knob.style.translate = `${(x / length) * 2}rem ${(y / length) * 2}rem`;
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
      touch.x = touch.y = 0;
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
      // Spit aims while the button is held and throws on release.
      if (name === 'spit') touch.aim = true;
      else {
        touch[name] = true;
        if (name in pressed) pressed[name] = true;
      }
    });
    for (const type of ['pointerup', 'pointercancel']) {
      button.addEventListener(type, () => {
        if (name === 'spit' && touch.aim) pressed.spit = true;
        if (name === 'spit') touch.aim = false;
        else touch[name] = false;
      });
    }
  }

  const deadZone = (x, y) => {
    const length = Math.hypot(x, y);
    if (length < 0.18) return [0, 0];
    const k = Math.min((length - 0.18) / 0.77, 1) / length;
    return [x * k, y * k];
  };
  // Linux can report an Xbox controller with no standard mapping: its layout is moved to the standard one.
  function standard(pad) {
    if (pad.mapping === 'standard' || pad.axes.length < 6 || !/xbox|x-box|045e/i.test(pad.id ?? '')) return pad;
    const button = (i) => pad.buttons[i] ?? { pressed: false, value: 0 };
    const axis = (i) => pad.axes[i] ?? 0;
    const trigger = (i) => {
      const value = (axis(i) + 1) / 2;
      return { pressed: value > 0.35, value };
    };
    const cross = (pressed) => ({ pressed, value: Number(pressed) });
    return {
      axes: [axis(0), axis(1), axis(3), axis(4)],
      buttons: [button(0), button(1), button(2), button(3), button(4), button(5), trigger(2), trigger(5), button(6), button(7),
        button(9), button(10), cross(axis(7) < -0.5), cross(axis(7) > 0.5), cross(axis(6) < -0.5), cross(axis(6) > 0.5)],
    };
  }
  const active = (pad) => {
    const s = standard(pad);
    return s.buttons.some((b) => b.pressed || b.value > 0.35) || deadZone(s.axes[0] ?? 0, s.axes[1] ?? 0).some(Boolean) || deadZone(s.axes[2] ?? 0, s.axes[3] ?? 0).some(Boolean);
  };
  // The controller in use is the last one that showed activity: an idle device never takes the place of it.
  let chosen = null;
  function connected() {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p && p.connected);
    let current = pads.find((p) => p.index === chosen);
    if (!current || !active(current)) current = pads.find(active) ?? current;
    chosen = current?.index ?? null;
    return current ?? null;
  }
  function readPad(paused) {
    const device_ = connected();
    const gamepad = device_ && standard(device_);
    if (!gamepad) {
      held = [];
      return { x: 0, y: 0, cx: 0, cy: 0, jump: false, dash: false, aim: false, flat: false };
    }
    const value = (i) => gamepad.buttons[i]?.value ?? 0;
    const down = gamepad.buttons.map((b) => b.pressed || b.value > 0.35);
    const hit = (i) => down[i] && !held[i];
    const [x, y] = deadZone(gamepad.axes[0] ?? 0, gamepad.axes[1] ?? 0);
    const [cx, cy] = deadZone(gamepad.axes[2] ?? 0, gamepad.axes[3] ?? 0);
    if (down.some(Boolean) || x || y || cx || cy) use('pad');
    if (down.some((d, i) => d && !held[i])) onGesture();
    if (hit(9)) onMenu();
    if (!paused) {
      if (hit(0)) pressed.jump = true;
      if (hit(7)) pressed.dash = true;
      if (hit(2)) pressed.spit = true;
      if (hit(3)) pressed.checkpoint = true;
    }
    held = down;
    return { x, y: -y, cx, cy, jump: down[0], dash: value(7) > 0.35, aim: value(6) > 0.35, flat: down[1] };
  }
  addEventListener('gamepadconnected', () => use('pad'));
  addEventListener('gamepaddisconnected', () => use('keys'));

  const any = (...codes) => codes.some((c) => keys.has(c));
  return {
    release,
    get device() { return device; },
    vibrate(strong, weak, duration) {
      const gamepad = connected();
      if (device === 'pad' && gamepad?.vibrationActuator?.playEffect) {
        gamepad.vibrationActuator.playEffect('dual-rumble', { strongMagnitude: strong, weakMagnitude: weak, duration }).catch(() => {});
      }
    },
    read(dt, paused) {
      const pad = readPad(paused);
      let x = Number(any('KeyD', 'ArrowRight')) - Number(any('KeyA', 'ArrowLeft')) + pad.x + touch.x;
      let y = Number(any('KeyW', 'ArrowUp')) - Number(any('KeyS', 'ArrowDown')) + pad.y + touch.y;
      const total = Math.max(Math.hypot(x, y), 1);
      const frame = {
        dt,
        moveX: x / total,
        moveY: y / total,
        lookX: look.x + pad.cx * dt * 2.8,
        lookY: look.y + pad.cy * dt * 1.8,
        zoom: look.zoom,
        jumpHeld: keys.has('Space') || pad.jump || touch.jump,
        jump: pressed.jump,
        swallow: any('ShiftLeft', 'ShiftRight') || pad.dash || touch.dash,
        dash: pressed.dash,
        aim: mouseAim || pad.aim || touch.aim,
        spit: pressed.spit,
        flat: keys.has('KeyC') || pad.flat || touch.flat,
        checkpoint: pressed.checkpoint,
      };
      look.x = look.y = look.zoom = 0;
      for (const key of Object.keys(pressed)) pressed[key] = false;
      return frame;
    },
  };
}
