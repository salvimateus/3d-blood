// Runs the Blood simulation: in a worker, or on the page where a worker is not allowed.
/* global WASM */

const STREAMS = { back: 60000, backLines: 40000, shapes: 320000, mesh: 700000, lines: 800000, front: 40000, fx: 48000, events: 160, hud: 64, camera: 8, hair: 200000, sprites: 16000 };
const ORDER = Object.keys(STREAMS);

// eslint-disable-next-line no-unused-vars
function createHost(post) {
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
    return [pointer, length];
  };
  const input = alloc(24);
  const out = ORDER.map((name) => alloc(STREAMS[name]));
  const counts = alloc(12);
  let handle = 0n;

  return (message) => {
    if (message.type === 'init') {
      handle = wasm.solid_new(message.level);
      post({ type: 'ready' });
      return;
    }
    new Float32Array(wasm.memory.buffer, input[0], 24).set(message.input);
    const start = performance.now();
    wasm.solid_frame(handle, ...input, ...out.flat(), ...counts);
    const ms = performance.now() - start;
    // Views are made after the call: memory growth detaches the older ones.
    const n = new Uint32Array(wasm.memory.buffer, counts[0], 12);
    const frame = { type: 'frame', ms };
    const transfer = [];
    ORDER.forEach((name, i) => {
      frame[name] = new Float32Array(wasm.memory.buffer, out[i][0], n[i]).slice();
      transfer.push(frame[name].buffer);
    });
    post(frame, transfer);
  };
}

if (typeof document === 'undefined') {
  let host = null;
  self.onmessage = (event) => {
    host ??= createHost((data, transfer) => self.postMessage(data, transfer ?? []));
    host(event.data);
  };
}
