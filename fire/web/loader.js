// Loads the WASM and lends it buffers that stay allocated. No mathematics here.
// The same source runs in the page, in the workers and in Node.
function loadWasm(bytes) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  return wasm;
}

// A buffer in the WASM memory. Views are made on demand, because growth of the memory detaches them.
function lend(wasm, length, Type = Float32Array) {
  const size = Type.BYTES_PER_ELEMENT;
  const pointer = wasm.blood_alloc(length * size, 16) >>> 0;
  if (!pointer) throw new Error('out of memory');
  new Uint8Array(wasm.memory.buffer, pointer, length * size).fill(0);
  return { args: [pointer, length], get view() { return new Type(wasm.memory.buffer, pointer, length); } };
}

function solverSizes(wasm, nx) {
  const out = lend(wasm, 8);
  wasm.valley_sizes(nx, ...out.args);
  const [halo, ghost, stats, dt, lx, lz, fallTime] = out.view;
  return { halo, ghost, stats, dt, lx, lz, fallTime };
}

// One strip of the valley: rows [own0, own1) of an nx by nz grid.
function createStrip(wasm, nx, nz, own0, own1) {
  const sizes = solverSizes(wasm, nx);
  const handle = wasm.valley_new(nx, nz, own0, own1);
  const cells = nx * (own1 - own0);
  const halo = lend(wasm, sizes.halo * nx);
  const state = lend(wasm, cells * 4);
  const extra = lend(wasm, cells * 2);
  const stats = lend(wasm, sizes.stats, Float64Array);
  const bed = lend(wasm, cells);
  const rocks = lend(wasm, 64 * 7);
  return {
    sizes, cells,
    step(gate) { wasm.valley_step(handle, gate); },
    pack(top) { wasm.valley_pack(handle, top ? 1 : 0, ...halo.args); return halo.view.slice(); },
    unpack(top, data) { halo.view.set(data); wasm.valley_unpack(handle, top ? 1 : 0, ...halo.args); },
    snapshot() {
      wasm.valley_snapshot(handle, ...state.args, ...extra.args, ...stats.args);
      return { state: state.view.slice(), extra: extra.view.slice(), stats: stats.view.slice() };
    },
    bed() { wasm.valley_bed(handle, ...bed.args); return bed.view.slice(); },
    rocks(list) {
      rocks.view.set(list.subarray(0, rocks.args[1]));
      wasm.valley_rocks(handle, rocks.args[0], Math.min(list.length, rocks.args[1]));
    },
    reset() { wasm.valley_reset(handle); },
  };
}
