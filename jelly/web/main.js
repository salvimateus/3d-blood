// Bridge only: input, interface and sound on the page; the physics runs in a worker; the camera comes from Blood.
/* global WASM, WORKER, loadJelly, createHost, createRenderer, createSound */
const canvas = document.querySelector('canvas');
const status = document.querySelector('#status');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) && Number.isFinite(+query.get(name)) ? +query.get(name) : fallback);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = Math.min(innerWidth, innerHeight) < 600;
const touch = matchMedia('(pointer: coarse)').matches || narrow;
const SUBSTEP = 1 / 120;
const [tetCell, SKIN_CELL] = CELLS[touch ? 'touch' : 'desktop'];
const TET_CELL = number('cell', tetCell);
const frozen = query.has('t') ? Math.max(number('t', 0), 0) : -1;

function fail(message) {
  status.textContent = message;
  status.hidden = false;
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: frozen >= 0 });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir a mesa em 3D.');
  let renderer = createRenderer(gl);
  const sound = createSound();
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));

  // The page has its own instance, for the camera only.
  const camera = loadJelly(bytes);
  const cameraInput = camera.alloc(4);
  const cameraOutput = camera.alloc(40);
  const orbit = {
    yaw: (number('yaw', 8) * Math.PI) / 180, pitch: (number('pitch', 31) * Math.PI) / 180, zoom: number('zoom', 1),
    spinX: 0, spinY: 0, idle: 0,
  };
  const view = (panels = 1) => {
    camera.f32(cameraInput).set([orbit.yaw, orbit.pitch, orbit.zoom * (panels > 1 ? (narrow ? 0.74 : 0.55) : 1), canvas.clientWidth / panels / Math.max(canvas.clientHeight, 1)]);
    camera.wasm.jelly_camera(...cameraInput, ...cameraOutput);
    return camera.f32(cameraOutput).slice();
  };

  let statics = null;
  let state = null;
  let busy = false;
  let drag = null;
  let pending = 0;
  let slow = false;
  let showMesh = query.get('mesh') === '1';
  let method = query.get('method') === '1' ? 1 : 0;
  let stepMs = 0;
  let memory = 0;
  const impacts = new Float32Array(32);
  let nextImpact = 0;
  const stats = { frames: 0, since: performance.now(), fps: 0, sumStep: 0, steps: 0, step: 0 };
  const lastWobble = [];

  const commands = [['method', method]];
  if (query.has('iterations')) commands.push(['iterations', number('iterations', 5)]);

  // --- physics host ---
  let send;
  const receive = (message) => {
    if (message.type === 'statics') {
      statics = message.statics;
      renderer.setStatics(statics);
      state = null;
    } else if (message.type === 'state') {
      busy = false;
      if (!statics || message.state.skin.length !== statics.skin * 6) return;
      state = message.state;
      memory = message.memory;
      if (message.substeps) {
        stats.sumStep += message.stepMs / message.substeps;
        stats.steps += 1;
      }
      feedback(state.info);
      status.hidden = true;
    } else if (message.type === 'touched') {
      touched(message);
    } else if (message.type === 'error') {
      console.error(message.message);
      fail('A simulação parou por um erro. Recarregue a página.');
    }
  };
  const inline = () => {
    const handle = createHost((data) => queueMicrotask(() => receive(data)));
    send = (message) => handle(message);
  };
  try {
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = (event) => receive(event.data);
    worker.onerror = (event) => {
      console.error(event.message);
      fail('A simulação parou por um erro. Recarregue a página.');
    };
    send = (message) => worker.postMessage(message);
    window.jellyThread = 'worker';
  } catch {
    inline();
    window.jellyThread = 'page';
  }
  const warm = frozen >= 0 ? Math.round(frozen / SUBSTEP) : 0;
  send({ type: 'init', bytes, tetCell: TET_CELL, skinCell: SKIN_CELL, commands, warm });

  // --- the scene of the paper: the same table twice, one method on each half ---
  let paper = null;
  let spare = null;
  const spawn = (method) => {
    const side = { statics: null, state: null, busy: false, renderer: method === 0 ? renderer : (spare ??= createRenderer(gl)), worker: null };
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    side.worker = new Worker(url);
    side.worker.onmessage = ({ data }) => {
      if (!paper?.includes(side)) return;
      if (data.type === 'statics') {
        side.statics = data.statics;
        side.renderer.setStatics(side.statics);
      } else if (data.type === 'state') {
        side.busy = false;
        side.state = data.state;
        if (data.substeps) {
          stats.sumStep += data.stepMs / data.substeps;
          stats.steps += 1;
        }
      } else if (data.type === 'error') {
        console.error(data.message);
        fail('A simulação parou por um erro. Recarregue a página.');
      }
    };
    side.worker.postMessage({ type: 'init', bytes, tetCell: TET_CELL, skinCell: SKIN_CELL, commands: [['paper', method]], warm });
    return side;
  };
  const closePaper = () => {
    if (!paper) return;
    for (const side of paper) side.worker.terminate();
    paper = null;
    // The main renderer holds the buffers of the comparison: give it back the table.
    if (statics) renderer.setStatics(statics);
  };
  const openPaper = () => {
    closePaper();
    paper = [null, null];
    paper = [0, 1].map(spawn);
  };
  const command = (name, value = 0) => send({ type: 'command', name, value });

  function feedback(info) {
    for (let i = 0; i < info[1]; i++) {
      const [x, y, z, strength] = info.subarray(32 + i * 4, 36 + i * 4);
      if (strength > 2.6) {
        impacts.set([x, y, z, 1], nextImpact * 4);
        nextImpact = (nextImpact + 1) % 8;
        sound.squash(strength);
      }
    }
    // A body that suddenly shakes hums.
    for (let b = 0; b < (statics?.bodies ?? 0); b++) {
      const shake = info[99 + b * 4];
      if (shake > 0.75 && performance.now() - (lastWobble[b] ?? 0) > 500) {
        lastWobble[b] = performance.now();
        sound.wobble(statics.ranges[b * 4 + 3], shake);
      }
    }
  }

  // --- pointer ---
  const pointers = new Map();
  let serial = 0;
  let lastTap = { time: 0, x: 0, y: 0 };
  const rayAt = (x, y) => {
    const c = view();
    const box = canvas.getBoundingClientRect();
    const nx = ((x - box.left) / box.width) * 2 - 1;
    const ny = 1 - ((y - box.top) / box.height) * 2;
    const dir = [0, 1, 2].map((i) => c[20 + i] + c[24 + i] * nx * c[32] + c[28 + i] * ny * c[33]);
    const length = Math.hypot(...dir);
    return { eye: [c[16], c[17], c[18]], forward: [c[20], c[21], c[22]], dir: dir.map((v) => v / length) };
  };
  const targetAt = (x, y, depth) => {
    const { eye, forward, dir } = rayAt(x, y);
    const along = dir[0] * forward[0] + dir[1] * forward[1] + dir[2] * forward[2];
    return eye.map((v, i) => v + (dir[i] * depth) / along);
  };

  function touched(message) {
    const { result, kind } = message;
    if (kind === 1) {
      if (result.hit && result.body >= 0) {
        impacts.set([...result.point, 1], nextImpact * 4);
        nextImpact = (nextImpact + 1) % 8;
        sound.wobble(statics.ranges[result.body * 4 + 3], 2);
      }
      return;
    }
    if (!drag || drag.serial !== message.serial) {
      if (result.hit) command('release');
      return;
    }
    if (!result.hit) {
      drag.mode = 'orbit';
      return;
    }
    const { eye, forward } = rayAt(drag.x, drag.y);
    drag.mode = 'grab';
    drag.body = result.body;
    drag.depth = result.point.reduce((sum, v, i) => sum + (v - eye[i]) * forward[i], 0);
    canvas.classList.add('grabbing');
    if (result.body >= 0) sound.squash(2);
  }

  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const release = () => {
    if (drag?.mode === 'grab') {
      command('release');
      pending = 0;
      if (drag.body >= 0) sound.wobble(statics.ranges[drag.body * 4 + 3], 1.2);
    }
    drag = null;
    canvas.classList.remove('grabbing');
  };
  // A touch counts as a user gesture only when the finger lifts.
  canvas.addEventListener('pointerup', () => sound.start());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') sound.start();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.idle = 0;
    if (pointers.size > 1) return release();
    const { eye, dir } = rayAt(e.clientX, e.clientY);
    const now = performance.now();
    if (paper) {
      drag = { mode: 'orbit', serial: ++serial, x: e.clientX, y: e.clientY };
      return;
    }
    if (now - lastTap.time < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      send({ type: 'touch', kind: 1, serial: ++serial, ray: [...eye, ...dir] });
      lastTap = { time: 0, x: 0, y: 0 };
      return;
    }
    lastTap = { time: now, x: e.clientX, y: e.clientY };
    drag = { mode: 'waiting', serial: ++serial, x: e.clientX, y: e.clientY };
    orbit.spinX = 0;
    orbit.spinY = 0;
    if (e.button === 0 && !paper) send({ type: 'touch', kind: 0, serial, ray: [...eye, ...dir] });
    else drag.mode = 'orbit';
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const before = pointers.size === 2 ? spread() : 0;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    orbit.idle = 0;
    if (pointers.size === 2) {
      orbit.zoom = Math.min(1.9, Math.max(0.35, (orbit.zoom * before) / Math.max(spread(), 1)));
    } else if (drag) {
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.mode === 'orbit') {
        orbit.spinX = (-dx / canvas.clientHeight) * 4.5;
        orbit.spinY = (dy / canvas.clientHeight) * 3;
        orbit.yaw += orbit.spinX;
        orbit.pitch = Math.min(1.35, Math.max(0.12, orbit.pitch + orbit.spinY));
      }
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => {
      if (!pointers.delete(e.pointerId)) return;
      release();
    });
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.idle = 0;
    orbit.zoom = Math.min(1.9, Math.max(0.35, orbit.zoom * Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0012)));
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const moves = { ArrowLeft: [-0.08, 0, 1], ArrowRight: [0.08, 0, 1], ArrowUp: [0, 0.06, 1], ArrowDown: [0, -0.06, 1], '+': [0, 0, 0.92], '=': [0, 0, 0.92], '-': [0, 0, 1.08] };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    orbit.idle = 0;
    orbit.yaw += move[0];
    orbit.pitch = Math.min(1.35, Math.max(0.12, orbit.pitch + move[1]));
    orbit.zoom = Math.min(1.9, Math.max(0.35, orbit.zoom * move[2]));
  });

  // --- controls ---
  const element = (id) => document.getElementById(id);
  const show = (name, text) => { document.querySelector(`[data-for="${name}"]`).textContent = text; };
  const comma = (value, digits) => value.toFixed(digits).replace('.', ',');
  element('stiffness').addEventListener('input', (e) => {
    const factor = Math.exp(+e.target.value);
    command('stiffness', factor);
    show('stiffness', `${comma(factor, 1)}×`);
  });
  element('gravity').addEventListener('input', (e) => {
    command('gravity', +e.target.value);
    show('gravity', e.target.value);
  });
  element('mass').addEventListener('input', (e) => {
    // Density of the block, on a logarithmic scale.
    const density = 3 * Math.exp(+e.target.value);
    command('blockMass', density);
    const mass = density * 8 * 0.34 * 0.26 * 0.34;
    show('mass', `${comma(mass, mass < 10 ? 1 : 0)} kg`);
  });
  let added = 0;
  element('add').addEventListener('click', () => {
    sound.start();
    command('add', [4, 0, 5, 3, 2, 1][added++ % 6]);
  });
  element('drop').addEventListener('click', () => {
    sound.start();
    if (!statics) return;
    command('dropBlock', added++ % Math.max(statics.bodies, 1));
  });
  const toggle = (id, value) => element(id).setAttribute('aria-pressed', String(value));
  element('slow').addEventListener('click', () => toggle('slow', (slow = !slow)));
  const locked = ['stiffness', 'gravity', 'mass', 'add', 'drop', 'compare'];
  let before = null;
  const showPaper = (on) => {
    release();
    if (on) {
      // Seen from the side, so that a block that leaves the jelly stays in view.
      before = { yaw: orbit.yaw, pitch: orbit.pitch };
      orbit.yaw = (65 * Math.PI) / 180;
      orbit.pitch = (18 * Math.PI) / 180;
      openPaper();
    } else if (before) Object.assign(orbit, before);
    if (on) orbit.idle = -60;
    if (!on) closePaper();
    toggle('paper', on);
    element('labels').hidden = !on;
    for (const id of locked) element(id).disabled = on;
    if (on && narrow) element('controls').open = false;
  };
  element('paper').addEventListener('click', () => showPaper(!paper));
  element('reset').addEventListener('click', () => {
    if (paper) return openPaper();
    release();
    command('reset');
    element('mass').value = '1.11';
    show('mass', '2 kg');
  });
  element('mesh').addEventListener('click', () => toggle('mesh', (showMesh = !showMesh)));
  element('compare').addEventListener('click', () => {
    method = 1 - method;
    command('method', method);
    toggle('compare', method === 1);
  });
  element('sound').addEventListener('click', () => {
    sound.start();
    const on = sound.toggle();
    toggle('sound', on);
    element('sound').textContent = on ? 'Som ligado' : 'Som mudo';
  });
  toggle('mesh', showMesh);
  toggle('compare', method === 1);
  if (narrow) {
    element('controls').open = false;
    element('stats').open = false;
  }
  if (query.get('ui') === '0') for (const id of ['controls', 'stats']) element(id).style.display = 'none';

  // --- frame ---
  let lost = false;
  let last = null;
  let accumulator = 0;
  let previous = 0;
  const bodies = new Float32Array(14 * 4);

  let total = 0;
  function draw(side, c, now, x) {
    const info = side.state.info;
    const count = side.statics.bodies;
    const order = [];
    for (let b = 0; b < count; b++) {
      bodies.set([info[96 + b * 4], info[97 + b * 4], info[98 + b * 4], RADII[side.statics.ranges[b * 4]]], b * 4);
      order.push(b);
    }
    const depth = (b) => (bodies[b * 4] - c[16]) * c[20] + (bodies[b * 4 + 1] - c[17]) * c[21] + (bodies[b * 4 + 2] - c[18]) * c[22];
    order.sort((a, b) => depth(b) - depth(a));
    side.renderer.draw({
      x, camera: c, time: now / 1000, skin: side.state.skin, sim: side.state.sim, dots: side.state.dots, bodies, count, order, impacts, showMesh,
      block: info[6] ? info.subarray(8, 24) : null,
      discs: [info.subarray(24, 28), info.subarray(28, 32)],
    });
  }

  function tick(now) {
    if (lost) return;
    requestAnimationFrame(tick);
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    const ratio = Math.min(devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / Math.max(canvas.clientWidth * canvas.clientHeight, 1)));
    const width = Math.max(Math.round(canvas.clientWidth * ratio), 1);
    const height = Math.max(Math.round(canvas.clientHeight * ratio), 1);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const panels = paper ? 2 : 1;
    const panelWidth = Math.floor(width / panels);
    for (const r of paper ? paper.map((side) => side.renderer) : [renderer]) {
      const size = r.size();
      if (!size || size[0] !== panelWidth || size[1] !== height) r.resize(panelWidth, height);
    }

    if (frozen < 0) {
      orbit.idle += dt;
      if (!drag) {
        // Inertia after a drag, then a slow orbit when nobody touches the scene.
        const decay = Math.exp(-dt * 5);
        orbit.yaw += orbit.spinX * dt * 30;
        orbit.pitch = Math.min(1.35, Math.max(0.12, orbit.pitch + orbit.spinY * dt * 30));
        orbit.spinX *= decay;
        orbit.spinY *= decay;
        if (orbit.idle > 6 && !reduced.matches) orbit.yaw += dt * 0.05;
      }
      accumulator = Math.min(accumulator + (slow ? dt * 0.25 : dt), 4 * SUBSTEP);
      if (paper) {
        // Both halves advance by the same steps, so that they stay at the same instant.
        if (paper.every((side) => side.state && !side.busy)) {
          const substeps = Math.floor(accumulator / SUBSTEP + 0.25);
          if (substeps > 0) {
            accumulator = Math.max(accumulator - substeps * SUBSTEP, 0);
            total += substeps;
            for (const side of paper) {
              side.busy = true;
              side.worker.postMessage({ type: 'step', substeps });
            }
          }
        }
      } else if (!busy && statics && state) {
        const substeps = Math.floor(accumulator / SUBSTEP + 0.25);
        if (substeps > 0) {
          accumulator = Math.max(accumulator - substeps * SUBSTEP, 0);
          busy = true;
          total += substeps;
          const target = drag?.mode === 'grab' ? targetAt(drag.x, drag.y, drag.depth) : null;
          send({ type: 'step', substeps, drag: target });
        }
      }
    }
    for (let i = 0; i < 8; i++) impacts[i * 4 + 3] = Math.max(impacts[i * 4 + 3] - dt * 2.4, 0);
    const sides = paper ?? [{ statics, state, renderer }];
    if (sides.some((side) => !side.statics || !side.state)) return;
    const c = view(sides.length);
    sides.forEach((side, i) => draw(side, c, now, i * panelWidth));
    if (paper) {
      paper.forEach((side, i) => {
        document.querySelector(`[data-side="${i}"]`).textContent = `altura do centro do bloco: ${comma(side.state.info[21], 2)}`;
      });
      window.jellyPaper = paper.map((side) => ({ at: [side.state.info[20], side.state.info[21], side.state.info[22]].map((v) => +v.toFixed(2)), block: side.state.info[21], finite: side.state.info[5], worst: side.state.info[160] }));
    } else window.jellyPaper = null;
    stats.frames += 1;
    if (now - stats.since >= 500) {
      stats.fps = (stats.frames * 1000) / (now - stats.since);
      if (stats.steps) stats.step = stats.sumStep / stats.steps;
      stats.since = now;
      stats.frames = 0;
      stats.sumStep = 0;
      stats.steps = 0;
      const put = (name, text) => { document.querySelector(`[data-stat="${name}"]`).textContent = text; };
      put('method', paper ? 'AVBD e XPBD' : method ? 'XPBD (jogos)' : 'AVBD');
      put('vertices', statics.sim);
      put('tets', statics.tets);
      put('step', comma(stats.step, 2));
      put('fps', stats.fps.toFixed(0));
    }
    // Read by the tests.
    if (!statics || !state) return;
    const info = state.info;
    window.jellyState = { substeps: total, fps: stats.fps, step: stats.step, finite: info[5], inversions: info[4], resets: info[3], worst: info[160], kinetic: info[7], grab: info[2], contacts: info[0], block: [info[20], info[21], info[22]], bodies: Array.from(info.subarray(96, 96 + statics.bodies * 4)), memory, tets: statics.tets, vertices: statics.sim, yaw: orbit.yaw, mode: drag?.mode ?? null };
  }

  document.addEventListener('visibilitychange', () => {
    last = null;
    release();
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    fail('O contexto gráfico foi perdido. Aguardando o navegador restaurar…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(gl);
    spare = null;
    if (paper) showPaper(false);
    if (statics) renderer.setStatics(statics);
    lost = false;
    last = null;
    status.hidden = true;
    requestAnimationFrame(tick);
  });
  requestAnimationFrame(tick);
}

// Let the loading message paint before the scene is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível iniciar a cena 3D neste navegador.');
  }
}, 0));
