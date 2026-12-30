// The clock of the water: it hands fixed steps to the workers and never asks for more than one batch
// at a time, so that a slow computer sees slow motion and no step is ever skipped or stretched.
function createEngine(bytes, wasm, { nx, nz, workers }, onState) {
  const sizes = solverSizes(wasm, nx);
  const split = lend(wasm, workers + 1);
  wasm.valley_split(nx, nz, workers, ...split.args);
  const rows = [...split.view].map(Math.round);
  const channels = Array.from({ length: workers - 1 }, () => new MessageChannel());
  const url = URL.createObjectURL(new Blob([SIM_WORKER], { type: 'text/javascript' }));

  const state = lend(wasm, nx * nz * 4);
  const extra = lend(wasm, nx * nz * 2);
  const bed = lend(wasm, nx * nz);

  let waiting = 0;
  let parts = [];
  let beds = workers;
  let owed = 0;
  let gate = 0;
  let commands = [];
  let issued = 0;
  const info = { dt: sizes.dt, stepMs: 0, copyMs: 0, speed: 1, stats: null, simulated: 0, gateFlow: 0, fallFlow: 0, rows };

  const list = rows.slice(0, -1).map((own0, k) => {
    const worker = new Worker(url);
    const prev = k > 0 ? channels[k - 1].port2 : null;
    const next = k < workers - 1 ? channels[k].port1 : null;
    worker.postMessage({ type: 'start', bytes, nx, nz, own0, own1: rows[k + 1], prev, next }, [prev, next].filter(Boolean));
    worker.onmessage = ({ data }) => {
      if (data.type === 'bed') {
        bed.view.set(data.data, own0 * nx);
        beds -= 1;
        if (beds === 0) engine.onBed();
        return;
      }
      parts[k] = data;
      waiting -= 1;
      if (waiting === 0) finish();
    };
    worker.onerror = (event) => engine.onError(event.message);
    return worker;
  });

  function finish() {
    const total = { total: 0, upper: 0, lower: 0, air: 0, gate: 0, fall: 0, speed: 0, least: 0, bad: 0, tiles: 0, step: 0 };
    let busy = 0;
    let copy = 0;
    for (let k = 0; k < workers; k++) {
      const part = parts[k];
      state.view.set(part.state, rows[k] * nx * 4);
      extra.view.set(part.extra, rows[k] * nx * 2);
      const [volume, upper, lower, air, gateVolume, fallVolume, speed, least, bad, tiles, step] = part.stats;
      total.total += volume; total.upper += upper; total.lower += lower; total.air += air;
      total.gate += gateVolume; total.fall += fallVolume; total.bad += bad; total.tiles += tiles;
      total.speed = Math.max(total.speed, speed);
      total.least = Math.min(total.least, least);
      total.step = step;
      busy = Math.max(busy, part.busy);
      copy = Math.max(copy, part.copy);
    }
    const seconds = parts[0].steps * sizes.dt;
    info.simulated += seconds;
    if (parts[0].steps) {
      info.stepMs += (busy / parts[0].steps - info.stepMs) * (info.stepMs ? 0.05 : 1);
      info.gateFlow += (total.gate / seconds - info.gateFlow) * 0.1;
      info.fallFlow += (total.fall / seconds - info.fallFlow) * 0.1;
    }
    info.copyMs = copy;
    info.stats = total;
    parts = [];
    onState();
  }

  const post = (message) => list.forEach((w) => w.postMessage(message));
  let lastIssue = 0;

  const engine = {
    state, extra, bed, info, nx, nz, sizes,
    onBed() {},
    onError() {},
    get ready() { return beds <= 0; },
    get idle() { return waiting === 0 && beds <= 0; },
    command(message) { commands.push(message); },
    // `elapsed` is scene time to add; `target` is the opening of the gate at the end of it.
    advance(elapsed, target) {
      owed += elapsed;
      if (!engine.idle) return false;
      const sent = commands.length > 0;
      for (const c of commands) {
        if (c.type === 'rocks') beds = workers;
        if (c.type === 'reset') { gate = 0; owed = 0; info.simulated = 0; }
        post(c);
      }
      commands = [];
      // At most a twentieth of a second in one batch. What does not fit is dropped: slow motion.
      const most = Math.max(1, Math.ceil(0.05 / sizes.dt));
      let steps = Math.floor(owed / sizes.dt);
      if (steps > most) { steps = most; owed = 0; } else owed -= steps * sizes.dt;
      if (!steps && !sent) return false;
      const now = performance.now();
      if (steps && lastIssue) info.speed += (Math.min(1, steps * sizes.dt / Math.max((now - lastIssue) / 1000, 1e-3)) - info.speed) * 0.05;
      lastIssue = now;
      waiting = workers;
      parts = [];
      post({ type: 'run', steps, gateFrom: gate, gateTo: target });
      issued += steps;
      gate = target;
      return true;
    },
    // Runs many steps at once, for pictures of a chosen moment.
    jump(seconds, from, to) {
      if (!engine.idle) return false;
      waiting = workers;
      parts = [];
      post({ type: 'run', steps: Math.max(1, Math.round(seconds / sizes.dt)), gateFrom: from, gateTo: to });
      gate = to;
      lastIssue = 0;
      return true;
    },
  };
  return engine;
}
