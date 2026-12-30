// Loads the WebAssembly, feeds it commands at a fixed 30 Hz, and draws the state between two steps.
const STEP = 1 / 30;
const canvas = document.getElementById('scene');
const message = document.getElementById('message');
const query = new URLSearchParams(location.search);
const number = (name, fallback) => (query.has(name) ? Number(query.get(name)) : fallback);
const $ = (id) => document.getElementById(id);

function fail(text) {
  message.textContent = text;
  message.hidden = false;
}

function decode(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function loadGame() {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(decode(WASM)), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length, Type = Float32Array) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    // The memory can grow, so each use takes a new view.
    const view = () => new Type(wasm.memory.buffer, pointer, length);
    view().fill(0);
    return { args: [pointer, length], view };
  };
  const load = (text, Type = Float32Array) => {
    const bytes = decode(text);
    const block = alloc(bytes.length / 4, Type);
    block.view().set(new Type(bytes.buffer));
    return block;
  };

  const sizes = alloc(5, Uint32Array);
  wasm.add_game_sizes(...sizes.args);
  const [vertexCount, indexCount, uniformCount, inputCount, weightCount] = sizes.view();
  const vertices = alloc(vertexCount * 11);
  const indices = alloc(indexCount, Uint32Array);
  wasm.add_game_mesh(...vertices.args, ...indices.args);
  const film = alloc(5, Uint32Array);
  wasm.add_film_sizes(...film.args);
  const [commandCount, , trackSize, substeps, channelCount] = film.view();

  const frames = load(FRAMES);
  const clips = load(CLIPS);
  const table = alloc(frames.view().length / 34 * 77);
  wasm.add_motion_build(...frames.args, ...clips.args, ...table.args);
  const weights = load(WEIGHTS);
  if (weights.view().length !== weightCount) throw new Error('the policy does not fit the simulator');
  const roles = alloc(META.roles.length, Uint32Array);
  roles.view().set(META.roles);
  const handle = wasm.add_game_new(...table.args, ...clips.args, ...weights.args, ...roles.args, 1);
  if (RUN_WEIGHTS) wasm.add_game_runner(handle, ...load(RUN_WEIGHTS).args);
  ['jump', 'crouch', 'punch', 'kick', 'getup'].forEach((name, k) => {
    if (SKILL_WEIGHTS[name]) wasm.add_game_skill(handle, k, ...load(SKILL_WEIGHTS[name]).args);
  });

  const input = alloc(inputCount);
  const events = alloc(6);
  const status = alloc(8);
  const used = alloc(commandCount);
  const camera = alloc(8);
  const uniforms = alloc(uniformCount);
  const track = alloc(trackSize * substeps);
  const offsets = alloc(60);
  wasm.add_bvh_skeleton(...offsets.args);
  const frame = alloc(trackSize);
  const channels = alloc(channelCount);
  let rows = null;
  const result = () => ({ events: events.view(), status: status.view(), command: used.view() });
  return {
    vertices: vertices.view().slice(),
    indices: indices.view().slice(),
    step(fill) {
      fill(input.view());
      wasm.add_game_step(handle, ...input.args, ...events.args, ...status.args, ...used.args);
      return result();
    },
    play() {
      wasm.add_game_play(handle, ...events.args, ...status.args, ...used.args);
      return result();
    },
    restart(seed, variation = 0) {
      wasm.add_game_restart(handle, seed, variation);
    },
    load(values) {
      if (rows) wasm.blood_free(rows.args[0], rows.args[1] * 4);
      rows = alloc(Math.max(values.length, 1));
      rows.view().set(values);
      wasm.add_game_timeline(handle, rows.args[0], values.length);
    },
    view(alpha, seconds, look) {
      camera.view().set(look);
      wasm.add_game_view(handle, alpha, seconds, ...camera.args, ...uniforms.args);
      return uniforms.view();
    },
    // The substeps of the last step, 240 a second.
    substeps() {
      wasm.add_game_track(handle, ...track.args);
      const all = track.view();
      return Array.from({ length: substeps }, (_, i) => all.slice(i * trackSize, (i + 1) * trackSize));
    },
    offsets: () => offsets.view().slice(),
    channels(one) {
      frame.view().set(one);
      wasm.add_bvh_frame(...frame.args, ...channels.args);
      return channels.view().slice();
    },
  };
}

// The world ray under a point of the screen, from the columns of the view-projection matrix.
function rayThrough(uniforms, x, y) {
  const row = (r) => [uniforms[r], uniforms[4 + r], uniforms[8 + r]];
  const eye = [uniforms[32], uniforms[33], uniforms[34]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [right, up, forward] = [row(0), row(1), row(3)];
  const direction = [0, 1, 2].map((i) => forward[i] + right[i] * x / dot(right, right) + up[i] * y / dot(up, up));
  return [...eye, ...direction];
}

// The hints name only what the policy of this build can do. Roles: idle, walk, run, jump, crouch, punch, kick.
const can = (role) => META.roles[role] !== 255;
const list = (parts) => parts.filter(Boolean).join(' · ');
const stands = can(0);
// The export says whether the run control gives a run or a jog.
const run = META.gait ?? 'corre';
// With a get-up policy the character rises from a fall by itself.
const limp = (META.skills ?? []).includes('getup') ? 'B derruba (ele levanta sozinho)' : 'B amolece';
const HINTS = {
  keyboard: list([stands ? 'W A S D anda' : 'W A S D muda a direção', can(2) && `Shift ${run}`, can(3) && 'Espaço pula', can(4) && 'X (segure) agacha', can(5) && 'J soco', can(6) && 'K chute',
    limp, 'F ou clique no boneco joga bola', 'R reinicia', 'P pausa', 'M som', 'G grava', 'T repete', 'E exporta', 'C câmera livre']),
  gamepad: list([stands ? 'Analógico anda' : 'Analógico muda a direção', can(2) && `RT ${run}`, can(3) && 'A pula', can(4) && 'LT (segure) agacha', can(5) && 'X soco', can(6) && 'Y chute',
    limp, 'LB bola', 'View reinicia', 'Menu pausa', 'direcional: ↑ grava, ↓ repete, → exporta, ← câmera livre']),
  touch: list([stands ? 'Alavanca anda' : 'Alavanca muda a direção', 'arraste para girar', 'toque no boneco para jogar bola']),
};

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail('Seu navegador não oferece WebGL2, necessário para exibir o ginásio em 3D.');
  const game = loadGame();
  let renderer = createRenderer(gl, game.vertices, game.indices);
  const sound = createSound();
  const badge = $('badge');
  let stopped = false;
  let lost = false;
  let uniforms = null;
  let badgeTimer = 0;
  // 'live', 'record' or 'replay'.
  let mode = 'live';
  let recorder = null;
  let take = null;
  let free = false;
  let seed = 1 + (Math.random() * 1e6 | 0);

  const say = (text) => {
    badge.textContent = text;
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => (badge.textContent = ''), 3500);
  };
  const label = () => {
    $('record').textContent = mode === 'record' ? 'Parar' : 'Gravar';
    $('record').setAttribute('aria-pressed', String(mode === 'record'));
    $('replay').textContent = mode === 'replay' ? 'Sair da repetição' : 'Repetir';
    $('replay').disabled = !take && mode !== 'record';
    $('export').disabled = !take;
    $('free').setAttribute('aria-pressed', String(free));
  };
  const setPause = (value) => {
    stopped = value;
    $('paused').hidden = !value;
  };
  const finishRecording = () => {
    take = recorder.timeline();
    recorder = null;
    mode = 'live';
    say(`Gravado: ${take.duration.toFixed(1)} s`);
  };
  const film = {
    record() {
      if (mode === 'record') finishRecording();
      else {
        setPause(false);
        seed += 1;
        game.restart(seed);
        recorder = createRecorder(seed);
        mode = 'record';
        say('Gravando');
      }
      label();
    },
    replay() {
      if (mode === 'record') finishRecording();
      if (mode === 'replay') {
        mode = 'live';
        game.restart(seed);
      } else if (take) {
        setPause(false);
        game.restart(take.seed ?? 1, take.variation ?? 0);
        game.load(rowsOf(take.events));
        mode = 'replay';
        say('Repetindo');
      }
      label();
    },
    free() {
      free = !free;
      say(free ? 'Câmera livre: andar move a câmera, Q e Z sobem e descem' : 'Câmera segue o boneco');
      label();
    },
  };

  // Plays the take again without drawing it, and saves the motion. Frames are picked from the 240 Hz substeps.
  film.export = function exportTake() {
    if (mode === 'record') finishRecording();
    if (!take) return say('Grave ou carregue uma tomada antes de exportar');
    const fps = Number($('fps').value);
    const stride = 240 / fps;
    game.restart(take.seed ?? 1, take.variation ?? 0);
    game.load(rowsOf(take.events));
    const tracks = [];
    let end = null;
    for (let step = 0; step < 9000; step += 1) {
      const { status } = game.play();
      game.substeps().forEach((one, i) => {
        if ((step * 8 + i + 1) % stride === 0) tracks.push(one);
      });
      if (take.duration !== undefined) {
        if (step + 1 >= Math.round(take.duration * 30)) break;
      } else {
        if (status[6] > 0.5 && end === null) end = step;
        if (end !== null && step >= end + 60) break;
      }
    }
    download('tomada.bvh', bvhText(game.offsets(), tracks.map((t) => game.channels(t)), fps));
    download('tomada-contatos.json', sidecar(tracks, fps, { seed: take.seed ?? 1, variation: take.variation ?? 0 }));
    download('tomada-comandos.json', `${JSON.stringify(take, null, 1)}\n`);
    game.restart(seed);
    mode = 'live';
    label();
    say(`Exportado: ${tracks.length} quadros a ${fps} fps`);
  };

  const showDevice = (name) => {
    $('hint').textContent = HINTS[name];
    document.body.dataset.device = name;
  };
  const input = createInput(canvas, {
    gesture: () => sound.start(),
    restart: () => {
      if (mode === 'record') finishRecording();
      mode = 'live';
      game.restart(seed);
      setPause(false);
      label();
    },
    pause: () => setPause(!stopped),
    mute: () => {
      const muted = sound.toggle();
      $('mute').textContent = muted ? 'Som desligado' : 'Som ligado';
      $('mute').setAttribute('aria-pressed', String(muted));
    },
    film: (name) => film[name](),
    device: showDevice,
    connected: (on) => say(on ? 'Controle conectado' : 'Controle desconectado'),
    click: (px, py) => {
      if (!uniforms || stopped) return;
      const box = canvas.getBoundingClientRect();
      input.aim(rayThrough(uniforms, (px - box.left) / box.width * 2 - 1, 1 - (py - box.top) / box.height * 2));
    },
  });
  showDevice(input.device());
  // With a policy for the run, the notice is about the run: it shows for a while after the first one.
  let toWarn = Boolean(META.notice.startsWith('Ao correr'));
  const warn = (command) => {
    if (!toWarn || command[0] < 1 || command[0] > 2 || command[3] <= 0.5) return;
    toWarn = false;
    $('notice').hidden = false;
    setTimeout(() => { $('notice').hidden = true; }, 6000);
  };
  if (META.notice) {
    $('notice').textContent = META.notice;
    $('notice').hidden = toWarn;
  }
  if (META.progress) {
    $('progress').textContent = META.progress;
    $('progress').hidden = false;
  }
  for (const [press, role] of [['jump', 3], ['crouch', 4], ['punch', 5], ['kick', 6]]) document.querySelector(`[data-press="${press}"]`).hidden = !can(role);
  game.restart(seed);
  label();
  $('mute').addEventListener('click', () => {
    sound.start();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }));
  });
  $('resume').addEventListener('click', () => setPause(false));
  for (const name of ['record', 'replay', 'export', 'free']) $(name).addEventListener('click', () => film[name]());
  $('load').addEventListener('change', async (e) => {
    const [file] = e.target.files;
    if (!file) return;
    try {
      take = checkTimeline(JSON.parse(await file.text()));
      mode = 'live';
      film.replay();
    } catch (error) {
      say(`Não foi possível ler o arquivo: ${error.message}`);
    }
    e.target.value = '';
  });
  if (navigator.getGamepads) say('Com controle: aperte um botão para conectar');

  // Frozen time and camera angle give a repeatable picture.
  const frozen = number('t', -1);
  const turn = (number('yaw', 0) * Math.PI) / 180;
  if (frozen >= 0) {
    game.restart(1);
    for (let i = 0; i < Math.round(frozen / STEP); i += 1) game.step((out) => out.fill(0));
  }

  let last = null;
  let rest = 0;
  let turned = false;
  const stats = { frames: 0, seconds: 0, stepMs: 0, steps: 0, mode: 0, clip: 0, height: 0, x: 0, y: 0, speed: 0, film: 'live' };
  window.paperAdd = stats;
  window.paperAddTake = () => take;

  const frame = (stamp) => {
    requestAnimationFrame(frame);
    const seconds = last === null ? 0 : Math.min((stamp - last) / 1000, 0.1);
    last = stamp;
    if (lost) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    input.poll(seconds);
    if (!stopped && frozen < 0) {
      rest += seconds;
      while (rest >= STEP) {
        rest -= STEP;
        const begun = performance.now();
        const out = mode === 'replay' ? game.play() : game.step((values) => input.take(values, free));
        stats.stepMs += performance.now() - begun;
        stats.steps += 1;
        const { events, status, command } = out;
        [stats.mode, stats.clip, stats.height, stats.x, stats.y, stats.speed] = status;
        if (mode === 'record') recorder.add(command);
        warn(command);
        sound.play(events);
        if (events[1] > 0) input.rumble(Math.min(events[1], 1), 110);
        if (events[3] > 0) input.rumble(0.8, 220);
        if (mode === 'replay' && status[7] >= (take.duration ?? Infinity) - 1e-3) {
          setPause(false);
          film.replay();
          say('Fim da repetição');
        }
      }
    }
    stats.film = mode;
    const [lx, ly, zoom] = input.look();
    const [forward, side, lift] = free ? input.pan(seconds) : [0, 0, 0];
    const extra = turned ? 0 : turn;
    turned = true;
    uniforms = game.view(stopped || frozen >= 0 ? 1 : rest / STEP, frozen >= 0 ? 1 : seconds,
      [lx + extra, ly, zoom, width / Math.max(height, 1), free ? 1 : 0, forward, side, lift]);
    renderer.draw(uniforms, width, height);
    stats.frames += 1;
    stats.seconds += seconds;
    message.hidden = true;
  };

  document.addEventListener('visibilitychange', () => {
    last = null;
    rest = 0;
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    fail('O contexto gráfico foi perdido. Aguardando o navegador restaurar…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(gl, game.vertices, game.indices);
    lost = false;
  });
  requestAnimationFrame(frame);
}

// Let the loading message paint before the model is built.
requestAnimationFrame(() => setTimeout(() => {
  try {
    start();
  } catch (error) {
    console.error(error);
    fail('Não foi possível abrir o ginásio neste navegador.');
  }
}, 0));
