// One strip of the water. Neighbour strips trade their border rows over message ports, once per step.
let strip = null;
let prev = null;
let next = null;
let queue = Promise.resolve();

// Messages of one neighbour, in the order of the steps.
function inbox(port) {
  const held = [];
  let wake = null;
  port.onmessage = ({ data }) => {
    if (wake) { wake(data); wake = null; } else held.push(data);
  };
  return {
    send(data) { port.postMessage(data, [data.buffer]); },
    take() { return held.length ? Promise.resolve(held.shift()) : new Promise((done) => { wake = done; }); },
  };
}

const bed = () => {
  const data = strip.bed();
  self.postMessage({ type: 'bed', data }, [data.buffer]);
};

async function run({ steps, gateFrom, gateTo }) {
  let busy = 0;
  for (let n = 0; n < steps; n++) {
    let began = performance.now();
    if (prev) prev.send(strip.pack(false));
    if (next) next.send(strip.pack(true));
    busy += performance.now() - began;
    const before = prev ? await prev.take() : null;
    const after = next ? await next.take() : null;
    began = performance.now();
    if (before) strip.unpack(false, before);
    if (after) strip.unpack(true, after);
    strip.step(gateFrom + (gateTo - gateFrom) * (n + 1) / steps);
    busy += performance.now() - began;
  }
  const began = performance.now();
  const { state, extra, stats } = strip.snapshot();
  self.postMessage({ type: 'state', state, extra, stats, steps, busy, copy: performance.now() - began }, [state.buffer, extra.buffer, stats.buffer]);
}

// Rows of the bed for the GPU water, then this worker is done.
function bedRows({ bytes, nx, j0, h }) {
  const wasm = loadWasm(bytes);
  const out = lend(wasm, nx * h);
  const rocks = lend(wasm, 8);
  wasm.valley_bed_window(nx, 0, j0, nx, h, rocks.args[0], 0, ...out.args);
  const data = out.view.slice();
  self.postMessage({ data }, [data.buffer]);
}

self.onmessage = ({ data }) => {
  if (data.type === 'window') { bedRows(data); return; }
  if (data.type === 'start') {
    strip = createStrip(loadWasm(data.bytes), data.nx, data.nz, data.own0, data.own1);
    prev = data.prev && inbox(data.prev);
    next = data.next && inbox(data.next);
    bed();
    return;
  }
  queue = queue.then(() => {
    if (data.type === 'run') return run(data);
    if (data.type === 'rocks') { strip.rocks(data.data); bed(); }
    if (data.type === 'reset') strip.reset();
    return undefined;
  });
};
