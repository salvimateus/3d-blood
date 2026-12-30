// The clock of the GPU water, with the same face as createEngine. Blood still builds the bed and reads a
// small copy of the water for the camera, the floating things and the sound.
function createGpuEngine(gl, bytes, wasm, { nx, nz }, onState) {
  const gpu = createGpuSolver(gl, { nx, nz });
  const { small, sumSize, dx, dt } = gpu;
  const state = lend(wasm, small.nx * small.nz * 4);
  const extra = lend(wasm, small.nx * small.nz * 2);
  const bed = lend(wasm, small.nx * small.nz);
  const rockInput = lend(wasm, 48 * 7);
  const info = { dt, stepMs: 0, copyMs: 0, speed: 1, gpuMs: null, stats: null, simulated: 0, gateFlow: 0, fallFlow: 0, cap: Math.ceil(0.05 / dt), rows: [] };
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const proxy = glReader(gl);
  const sums = glReader(gl);
  const most = Math.ceil(0.05 / dt);

  let rocks = new Float32Array(0);
  let commands = [];
  let owed = 0;
  let gate = 0;
  let asked = 0;
  let given = 0;
  const fences = [];
  let query = null;
  let querySteps = 0;
  let ticks = 0;
  let waitingBed = true;
  let jump = null;

  // A window of the bed, from Blood, on a grid that is `across` cells wide.
  function window_(across, i0, j0, w, h) {
    const out = lend(wasm, w * h);
    rockInput.view.set(rocks);
    wasm.valley_bed_window(across, i0, j0, w, h, rockInput.args[0], rocks.length, ...out.args);
    const data = out.view.slice();
    wasm.blood_free(out.args[0], w * h * 4);
    return data;
  }

  function buildBed() {
    // Blood needs the bed too: for the camera, the leaves, the boat and the aim of the rocks.
    // Built first: building can grow the memory, which would detach a view taken before it.
    const coarse = window_(small.nx, 0, 0, small.nx, small.nz);
    bed.view.set(coarse);
    const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
    const url = URL.createObjectURL(new Blob([SIM_WORKER], { type: 'text/javascript' }));
    let left = count;
    for (let k = 0; k < count; k++) {
      const j0 = Math.round(nz * k / count);
      const h = Math.round(nz * (k + 1) / count) - j0;
      const worker = new Worker(url);
      worker.onmessage = ({ data }) => {
        gpu.setBed(data.data, 0, j0, nx, h);
        worker.terminate();
        left -= 1;
        if (left) return;
        gpu.reset();
        waitingBed = false;
        engine.onBed();
      };
      worker.onerror = (event) => engine.onError(event.message);
      worker.postMessage({ type: 'window', bytes, nx, j0, h });
    }
  }

  // Only the cells under a rock that came or went are built again.
  function setRocks(list) {
    const before = rocks;
    rocks = list.slice();
    for (const set of [before, rocks]) {
      for (let k = 0; k < set.length; k += 7) {
        for (const [across, down, apply] of [[nx, nz, (data, ...at) => gpu.setBed(data, ...at)], [small.nx, small.nz, (data, i0, j0, w, h) => {
          for (let j = 0; j < h; j++) bed.view.set(data.subarray(j * w, (j + 1) * w), (j0 + j) * small.nx + i0);
        }]]) {
          const cell = 220 / across;
          const i0 = Math.max(0, Math.floor((set[k] - set[k + 3] * 1.4) / cell));
          const j0 = Math.max(0, Math.floor((set[k + 2] - set[k + 5] * 1.4) / cell));
          const w = Math.min(across - i0, Math.ceil(set[k + 3] * 2.8 / cell) + 2);
          const h = Math.min(down - j0, Math.ceil(set[k + 5] * 2.8 / cell) + 2);
          apply(window_(across, i0, j0, w, h), i0, j0, w, h);
        }
      }
    }
  }

  function take() {
    if (proxy.poll()) {
      const [a, b] = proxy.last;
      state.view.set(a.data);
      const marks = extra.view;
      for (let c = 0; c < small.nx * small.nz; c++) {
        marks[c * 2] = b.data[c * 4];
        marks[c * 2 + 1] = b.data[c * 4 + 1];
      }
      flows();
      onState();
    }
    if (sums.poll()) {
      const [blocks, air] = sums.last;
      let total = 0, upper = 0, lower = 0, falling = 0, speed = 0, bad = 0;
      for (let c = 0; c < blocks.data.length; c += 4) {
        const h = blocks.data[c];
        if (h !== h) bad += 1;
        total += h; upper += blocks.data[c + 1]; lower += blocks.data[c + 2];
        speed = Math.max(speed, blocks.data[c + 3]);
      }
      for (let c = 0; c < air.data.length; c += 4) falling += air.data[c];
      const area = dx * dx;
      info.stats = { total: (total + falling) * area, upper: upper * area, lower: lower * area, air: falling * area, speed, least: 0, bad, tiles: 0, step: gpu.step };
    }
  }

  // Flow through the gate and over the lip, from the small copy.
  function flows() {
    const cell = 220 / small.nx;
    const across = (x, from, to) => {
      const i = Math.floor(x / cell);
      let q = 0;
      for (let j = Math.floor(from / cell); j < to / cell; j++) {
        const c = (j * small.nx + i) * 4;
        q += Math.max(0, state.view[c] * state.view[c + 1]) * cell;
      }
      return q;
    };
    info.gateFlow += (across(48.6, 52.6, 57.4) - info.gateFlow) * 0.1;
    info.fallFlow += (across(119.6, 55, 74) - info.fallFlow) * 0.1;
  }

  function readBack() {
    ticks += 1;
    if (!proxy.busy && ticks % 2 === 0) {
      proxy.last = gpu.proxyParts().map((p, k) => Object.assign(proxy.parts?.[k] ?? {}, p));
      proxy.parts = proxy.last;
      proxy.start(proxy.last);
    }
    if (!sums.busy && ticks % 30 === 1) {
      sums.last = gpu.sumParts().map((p, k) => Object.assign(sums.parts?.[k] ?? {}, p));
      sums.parts = sums.last;
      sums.start(sums.last);
    }
  }

  function timeQuery() {
    if (!query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      info.gpuMs = ms;
      info.stepMs += (ms / querySteps - info.stepMs) * (info.stepMs ? 0.1 : 1);
    }
    gl.deleteQuery(query);
    query = null;
  }

  function steps(count, from, to) {
    const timed = timer && !query;
    if (timed) {
      query = gl.createQuery();
      querySteps = count;
      gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    }
    gpu.advance(count, from, to);
    if (timed) gl.endQuery(timer.TIME_ELAPSED_EXT);
    info.simulated += count * dt;
  }

  const engine = {
    gpu, state, extra, bed, info, nx, nz, small,
    sizes: { dt, lx: 220, lz: 110 },
    onBed() {},
    onError() {},
    get ready() { return !waitingBed; },
    get idle() { return !waitingBed && !jump; },
    command(message) { commands.push(message); },
    advance(elapsed, target) {
      if (waitingBed) return false;
      timeQuery();
      take();
      for (const c of commands) {
        if (c.type === 'rocks') setRocks(c.data);
        if (c.type === 'reset') { gpu.reset(); gate = 0; owed = 0; info.simulated = 0; }
      }
      commands = [];
      if (jump) {
        // Many steps over several frames, for pictures of a chosen moment.
        const count = Math.min(40, jump.left);
        steps(count, jump.from, jump.to);
        jump.left -= count;
        jump.from = jump.to;
        if (!jump.left) jump = null;
        readBack();
        gate = target;
        return true;
      }
      owed += elapsed;
      asked += elapsed;
      if (asked > 1) {
        info.speed = Math.min(1, given / asked);
        asked = 0;
        given = 0;
      }
      // Two batches in flight at most: what the card cannot do in time becomes slow motion.
      while (fences.length && gl.getSyncParameter(fences[0], gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(fences.shift());
      if (fences.length >= 2) {
        if (owed > 0.1) owed = 0.1;
        return false;
      }
      let count = Math.floor(owed / dt);
      if (count > info.cap) { count = info.cap; owed = 0; } else owed -= count * dt;
      if (count) {
        steps(count, gate, target);
        given += count * dt;
        gate = target;
        fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
      }
      readBack();
      return count > 0;
    },
    // Only a batch that itself takes long is made shorter: a slow frame from drawing keeps its steps.
    pace(frameMs) {
      if (frameMs > 30 && info.gpuMs > 14) info.cap = Math.max(2, info.cap - 1);
      else info.cap = Math.min(most, info.cap + 1);
    },
    jump(seconds, from, to) {
      if (!engine.idle) return false;
      jump = { left: Math.max(1, Math.round(seconds / dt)), from, to };
      gate = to;
      return true;
    },
  };
  buildBed();
  return engine;
}
