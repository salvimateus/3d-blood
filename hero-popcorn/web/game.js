// Bridge of the playable fair: collects raw input, plays the sound events and draws.
/* global canvas, status, query, number, reduced, viewer, fail, loadScene, createProgram, createSound */
const KEY_BITS = {
  KeyW: 1, ArrowUp: 1, KeyS: 2, ArrowDown: 2, KeyA: 4, ArrowLeft: 4, KeyD: 8, ArrowRight: 8, Space: 16,
  KeyC: 32, ControlLeft: 32, ControlRight: 32, ShiftLeft: 128, ShiftRight: 128, KeyR: 256, Escape: 512, KeyP: 512, Enter: 1024,
};
// Buttons of the standard gamepad mapping.
const PAD_BITS = { 0: 16 | 1024, 1: 32, 3: 256, 6: 128, 7: 64, 9: 512, 10: 128, 12: 1, 13: 2, 14: 4, 15: 8 };
const SHOOT = 64;
const EVENT_RUMBLE = 18;
const EVENT_SOUND = 17;
const LOST_FOCUS = 9;
const STICK_REACH = 56;

const $ = (selector) => document.querySelector(selector);

function createInput(onGesture) {
  let held = new Set();
  let latched = 0;
  let mouse = 0;
  let dx = 0;
  let dy = 0;
  let action = 0;
  let paused = false;
  let lockFailed = false;
  const touch = { x: 0, y: 0, bits: 0, latched: 0, lookX: 0, lookY: 0, stick: null, look: new Map() };

  const release = () => {
    held = new Set();
    latched = 0;
    mouse = 0;
    touch.x = touch.y = 0;
    touch.bits = 0;
    touch.stick = null;
    touch.look.clear();
  };

  addEventListener('keydown', (e) => {
    onGesture();
    const bit = KEY_BITS[e.code];
    if (!bit) return;
    // A focused button keeps its own Enter and Space.
    if (e.target.closest?.('button') && (e.code === 'Enter' || e.code === 'Space')) return;
    e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    latched |= bit;
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => {
    release();
    action = LOST_FOCUS;
  });

  const lock = () => {
    if (document.pointerLockElement === canvas) return;
    try {
      canvas.requestPointerLock()?.catch(() => { lockFailed = true; });
    } catch {
      lockFailed = true;
    }
  };
  let wasLocked = false;
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (wasLocked && !locked && !paused) {
      release();
      action = LOST_FOCUS;
    }
    wasLocked = locked;
  });
  document.addEventListener('pointerlockerror', () => { lockFailed = true; });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    // The first click only takes the pointer.
    if (document.pointerLockElement !== canvas && !lockFailed) return lock();
    mouse |= SHOOT;
    latched |= SHOOT;
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse &= ~SHOOT;
  });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    dx += e.movementX;
    dy += e.movementY;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Touch: a stick on the left, buttons on the right, a drag elsewhere turns the camera.
  const stick = $('#stick');
  const knob = $('#stick span');
  const moveStick = (e) => {
    const x = (e.clientX - touch.stick.x) / STICK_REACH;
    const y = (e.clientY - touch.stick.y) / STICK_REACH;
    const length = Math.max(Math.hypot(x, y), 1);
    touch.x = x / length;
    touch.y = y / length;
    knob.style.translate = `${(touch.x * STICK_REACH) / 2}px ${(touch.y * STICK_REACH) / 2}px`;
  };
  stick.addEventListener('pointerdown', (e) => {
    onGesture();
    stick.setPointerCapture(e.pointerId);
    const box = stick.getBoundingClientRect();
    touch.stick = { id: e.pointerId, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    moveStick(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (touch.stick?.id === e.pointerId) moveStick(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, () => {
      touch.stick = null;
      touch.x = touch.y = 0;
      knob.style.translate = '0 0';
    });
  }
  for (const button of document.querySelectorAll('[data-touch]')) {
    const bit = +button.dataset.touch;
    button.addEventListener('pointerdown', (e) => {
      onGesture();
      button.setPointerCapture(e.pointerId);
      touch.bits |= bit;
      touch.latched |= bit;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, () => { touch.bits &= ~bit; });
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    onGesture();
    if (e.pointerType === 'mouse') return;
    document.body.classList.add('touch');
    canvas.setPointerCapture(e.pointerId);
    touch.look.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = touch.look.get(e.pointerId);
    if (!from) return;
    touch.lookX += (e.clientX - from.x) / innerHeight;
    touch.lookY += (e.clientY - from.y) / innerHeight;
    from.x = e.clientX;
    from.y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => touch.look.delete(e.pointerId));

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
    for (const pad of pads) {
      const values = [...pad.axes, ...pad.buttons.map((b) => b.value)];
      const before = rest.get(pad.index);
      if (before && !values.some((v, i) => Math.abs(v - before[i]) > 0.3)) continue;
      if (before) chosen = pad.index;
      rest.set(pad.index, values);
    }
    return pads.find((p) => p.index === chosen) ?? pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
  };
  // The standard layout. Xbox controllers on Linux can come without the mapping.
  const gamepad = () => {
    const pad = activePad();
    if (!pad || pad.mapping === 'standard' || pad.axes.length < 6 || !/xbox|x-box|045e/i.test(pad.id)) return pad;
    const button = (i) => pad.buttons[i] ?? { pressed: false, value: 0 };
    const axis = (i) => pad.axes[i] ?? 0;
    const trigger = (i) => ({ pressed: axis(i) > -0.3, value: (axis(i) + 1) / 2 });
    const cross = (pressed) => ({ pressed, value: +pressed });
    return {
      vibrationActuator: pad.vibrationActuator,
      axes: [axis(0), axis(1), axis(3), axis(4)],
      buttons: [button(0), button(1), button(2), button(3), button(4), button(5), trigger(2), trigger(5), button(6), button(7),
        button(9), button(10), cross(axis(7) < -0.5), cross(axis(7) > 0.5), cross(axis(6) < -0.5), cross(axis(6) > 0.5)],
    };
  };

  return {
    lock,
    gamepad,
    pick(item) { action = item + 1; },
    read(isPaused) {
      paused = isPaused;
      let keys = latched | mouse;
      for (const code of held) keys |= KEY_BITS[code];
      const pad = gamepad();
      let bits = 0;
      pad?.buttons.forEach((button, i) => {
        if (PAD_BITS[i] && (button.pressed || button.value > 0.35)) bits |= PAD_BITS[i];
      });
      const axes = pad?.axes ?? [];
      const sample = [keys, dx, dy, pad ? 1 : 0, axes[0] ?? 0, axes[1] ?? 0, axes[2] ?? 0, axes[3] ?? 0, bits,
        touch.x, touch.y, touch.bits | touch.latched, touch.lookX, touch.lookY, action];
      latched = 0;
      touch.latched = 0;
      dx = dy = action = 0;
      touch.lookX = touch.lookY = 0;
      return sample;
    },
  };
}

function loadGame() {
  const scene = loadScene();
  const { wasm, alloc, f32, u32 } = scene;
  const sizes = alloc(16);
  wasm.popcorn_game_sizes(...sizes);
  const [stateBytes, inputFloats, eventFloats, hudWords, instanceFloats, meshCount, ...rooms] = u32(sizes);
  const counts = alloc(3);
  const verts = alloc(4000 * scene.stride);
  const indices = alloc(24000);
  const props = rooms.slice(0, meshCount).map((room, mesh) => {
    wasm.popcorn_unit_mesh(mesh, ...verts, ...indices, ...counts);
    const [indexCount, vertexCount, overflow] = u32(counts);
    if (overflow) throw new Error('prop buffers do not fit');
    return { room, verts: f32(verts).slice(0, vertexCount * scene.stride), indices: u32(indices).slice(0, indexCount) };
  });
  const state = wasm.blood_alloc(stateBytes, 16) >>> 0;
  if (!state) throw new Error('out of memory');
  new Uint8Array(wasm.memory.buffer, state, stateBytes).fill(0);
  const buffers = {
    input: alloc(inputFloats), uniforms: alloc(115 * 4), instances: alloc(instanceFloats), hero: alloc(scene.instanceFloats),
    hose: alloc(scene.hoseFloats), events: alloc(eventFloats), hud: alloc(hudWords), probe: alloc(12),
  };
  return {
    ...scene, props, instanceFloats, heroFloats: scene.instanceFloats,
    play(input) {
      f32(buffers.input).set(input);
      wasm.popcorn_play(state, ...buffers.input, ...buffers.uniforms, ...buffers.instances, ...buffers.hero, ...buffers.hose, ...buffers.events, ...buffers.hud);
      return {
        uniforms: f32(buffers.uniforms), instances: f32(buffers.instances), hero: f32(buffers.hero), hose: f32(buffers.hose),
        events: f32(buffers.events), hud: u32(buffers.hud),
      };
    },
    probe() {
      wasm.popcorn_probe(state, ...buffers.probe);
      return Array.from(f32(buffers.probe));
    },
  };
}

function createGameRenderer(gl, scene, shadowSize) {
  const programs = {
    solid: createProgram(gl, 'skin.vert', 'solid.frag'),
    kernel: createProgram(gl, 'kernel.vert', 'solid.frag'),
    prop: createProgram(gl, 'prop.vert', 'solid.frag'),
    glass: createProgram(gl, 'skin.vert', 'glass.frag'),
    sky: createProgram(gl, 'screen.vert', 'sky.frag'),
    blob: createProgram(gl, 'blob.vert', 'blob.frag'),
    flash: createProgram(gl, 'flash.vert', 'flash.frag'),
    overlay: createProgram(gl, 'screen.vert', 'overlay.frag'),
  };
  const buffer = (target, data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const attribute = (location, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };
  const vertexArray = (verts, indices, count = 5) => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const vertices = buffer(gl.ARRAY_BUFFER, verts, typeof verts === 'number' ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    [[3, 0], [3, 3], [3, 6], [3, 9], [4, 12]].slice(0, count).forEach(([size, offset], i) => attribute(i, size, scene.stride, offset));
    buffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    return { array, vertices };
  };
  const body = vertexArray(scene.mesh.verts, scene.mesh.indices);
  const hose = vertexArray(scene.hoseFloats * 4, scene.mesh.indices.subarray(scene.total));
  const hat = vertexArray(scene.kernel.verts, scene.kernel.indices, 4);
  const hatInstances = buffer(gl.ARRAY_BUFFER, scene.heroFloats * 4, gl.DYNAMIC_DRAW);
  attribute(5, 4, 8, 0, 1);
  attribute(6, 4, 8, 4, 1);

  // One instance buffer, cut into a fixed stretch for each mesh.
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, scene.instanceFloats * 4, gl.DYNAMIC_DRAW);
  let start = 0;
  const props = scene.props.map((mesh) => {
    const { array } = vertexArray(mesh.verts, mesh.indices, 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let i = 0; i < 4; i++) attribute(5 + i, 4, 16, start * 16 + i * 4, 1);
    const prop = { array, count: mesh.indices.length, start, room: mesh.room };
    start += mesh.room;
    return prop;
  });
  const empty = gl.createVertexArray();

  const shadowMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  const shadowFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);

  let block = null;
  const use = (pass, depth = false) => {
    gl.useProgram(pass.p);
    if (pass.u) gl.uniform4fv(pass.u, block);
    if (pass.u_depth) gl.uniform1i(pass.u_depth, depth);
    if (pass.u_shadow) gl.uniform1i(pass.u_shadow, 0);
  };
  const screen = (pass, mode = gl.TRIANGLES, count = 3) => {
    use(pass);
    gl.bindVertexArray(empty);
    gl.drawArrays(mode, 0, count);
  };

  function solids(frame, depth) {
    use(programs.solid, depth);
    gl.bindVertexArray(body.array);
    gl.drawElements(gl.TRIANGLES, scene.heroCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(hose.array);
    gl.drawElements(gl.TRIANGLES, scene.hoseIndices, gl.UNSIGNED_INT, 0);
    use(programs.kernel, depth);
    gl.bindVertexArray(hat.array);
    gl.drawElementsInstanced(gl.TRIANGLES, scene.kernel.indices.length, gl.UNSIGNED_INT, 0, frame.hud[8]);
    use(programs.prop, depth);
    props.forEach((prop, i) => {
      if (!frame.hud[10 + i]) return;
      gl.bindVertexArray(prop.array);
      gl.drawElementsInstanced(gl.TRIANGLES, prop.count, gl.UNSIGNED_INT, 0, frame.hud[10 + i]);
    });
  }

  return function draw(frame) {
    block = frame.uniforms;
    gl.bindBuffer(gl.ARRAY_BUFFER, hose.vertices);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.hose);
    gl.bindBuffer(gl.ARRAY_BUFFER, hatInstances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.hero);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    props.forEach((prop, i) => {
      const length = frame.hud[10 + i] * 16;
      if (length) gl.bufferSubData(gl.ARRAY_BUFFER, prop.start * 64, frame.instances, prop.start * 16, length);
    });

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
    gl.viewport(0, 0, shadowSize, shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    solids(frame, true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    solids(frame, false);
    gl.depthFunc(gl.LEQUAL);
    screen(programs.sky);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (block[47] > 0) screen(programs.blob, gl.TRIANGLE_STRIP, 4);
    gl.enable(gl.CULL_FACE);
    use(programs.glass);
    gl.bindVertexArray(body.array);
    gl.drawElements(gl.TRIANGLES, scene.total - scene.opaque, gl.UNSIGNED_INT, scene.opaque * 4);
    gl.disable(gl.CULL_FACE);
    if (block[38] > 0) screen(programs.flash, gl.TRIANGLE_STRIP, 4);
    gl.disable(gl.DEPTH_TEST);
    screen(programs.overlay);
    gl.depthMask(true);
  };
}

const HINTS = [
  'WASD: andar · Shift: correr · Espaço: pular · C: abaixar · Clique: mirar e atirar · Esc: pausa',
  'Analógico: andar · LT: correr · A: pular · B: abaixar · RT: atirar · Menu: pausa',
  'Alavanca: andar · Arraste: olhar · Botões: pular, abaixar e atirar',
];

function startGame() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para jogar.');
  const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
  const maxDpr = small ? 1.75 : 1.25;
  const shadowSize = small ? 1024 : 2048;

  const scene = loadGame();
  let draw = createGameRenderer(gl, scene, shadowSize);
  const sound = createSound();
  const hud = $('#hud');
  const panel = $('#pause');
  const items = [...panel.querySelectorAll('button')];
  const mute = $('#mute');
  const soundHint = $('#sound-hint');
  const input = createInput(() => sound.unlock());
  let paused = false;
  let lost = false;
  let last = null;
  let shown = {};

  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'Jogo Zé Pipoca na feira: corra, pule e atire pipoca nos alvos. Os controles aparecem na tela e no painel de pausa.');
  hud.hidden = false;
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

  const setMute = () => {
    const muted = sound.toggle();
    mute.textContent = muted ? 'Som: desligado' : 'Som: ligado';
    mute.setAttribute('aria-pressed', muted);
    items[1].textContent = mute.textContent;
  };
  mute.addEventListener('click', () => {
    sound.unlock();
    setMute();
    mute.blur();
  });
  items.forEach((button, i) => button.addEventListener('click', () => {
    sound.unlock();
    input.pick(i);
    button.blur();
    if (i !== 1 && !document.body.classList.contains('touch')) input.lock();
  }));
  $('#open-pause').addEventListener('click', (e) => {
    sound.unlock();
    input.pick(8);
    e.currentTarget.blur();
  });
  addEventListener('gamepadconnected', () => {
    $('#toast').textContent = 'Controle conectado';
    setTimeout(() => { $('#toast').textContent = ''; }, 2500);
  });

  const rumble = (strength, seconds) => {
    const motor = input.gamepad()?.vibrationActuator;
    if (!motor?.playEffect) return;
    motor.playEffect('dual-rumble', { duration: seconds * 1000, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch(() => {});
  };

  // Text changes only when the value does, so screen readers are not flooded.
  const set = (key, value, apply) => {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  };
  function show(frame) {
    const [kernels, tickets, device, isPaused, menu, charge, finished, started] = frame.hud;
    paused = isPaused === 1;
    set('kernels', kernels, (v) => { $('#kernels').textContent = `${v}/20`; });
    set('tickets', tickets, (v) => { $('#tickets').textContent = `${v}/3`; });
    const shownDevice = started === 0 && document.body.classList.contains('touch') ? 2 : device;
    set('device', shownDevice, (v) => { $('#hint').textContent = HINTS[v]; });
    set('started', started, (v) => { $('#start').hidden = v === 1; });
    set('paused', paused, (v) => {
      panel.hidden = !v;
      if (v && document.pointerLockElement) document.exitPointerLock();
    });
    if (paused) set('menu', menu, (v) => items[v].focus({ preventScroll: true }));
    else delete shown.menu;
    set('finished', finished, (v) => { $('#finish').hidden = v !== 1; });
    $('#aim').style.setProperty('--charge', `${charge}%`);
    set('soundHint', sound.blocked() && !sound.muted(), (v) => { soundHint.hidden = !v; });

    const count = frame.events[0];
    for (let i = 0; i < count; i++) {
      const [id, a, b] = frame.events.subarray(1 + i * 3, 4 + i * 3);
      if (id === EVENT_RUMBLE) rumble(a, b);
      else if (id === EVENT_SOUND) setMute();
      else sound.play(id, a);
    }
    sound.setCharge(paused ? 0 : charge / 100);
    sound.music();
  }

  // Read-only view of the game for scripted play and checks.
  window.popcorn = { probe: () => scene.probe(), hud: () => ({ ...shown }) };

  function tick(now) {
    if (lost) return;
    requestAnimationFrame(tick);
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    const ratio = Math.min(devicePixelRatio || 1, maxDpr);
    const width = Math.max(Math.round(canvas.clientWidth * ratio), 1);
    const height = Math.max(Math.round(canvas.clientHeight * ratio), 1);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const frame = scene.play([dt, width / height, reduced.matches ? 1 : 0, ...input.read(paused)]);
    draw(frame);
    show(frame);
  }

  document.addEventListener('visibilitychange', () => { last = null; });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    fail('O contexto gráfico foi perdido. Aguardando o navegador restaurar…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = createGameRenderer(gl, scene, shadowSize);
    lost = false;
    last = null;
    status.hidden = true;
    requestAnimationFrame(tick);
  });
  status.hidden = true;
  requestAnimationFrame(tick);
}

if (!viewer) {
  requestAnimationFrame(() => setTimeout(() => {
    try {
      startGame();
    } catch (error) {
      console.error(error);
      fail('Não foi possível iniciar o jogo neste navegador.');
    }
  }, 0));
}
