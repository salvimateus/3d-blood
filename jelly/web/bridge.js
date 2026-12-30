// Calls into the Blood module. The same code runs on the page, in the physics worker and in the Node tools.
const LIMITS = { skin: 60000, indices: 360000, sim: 12000, edges: 120000, dots: 2000, bodies: 14 };
const COMMAND = { reset: 0, add: 1, gravity: 2, stiffness: 3, method: 4, dropBlock: 5, iterations: 6, substeps: 7, chebyshev: 8, release: 9, empty: 10, blockMass: 11, ramp: 12, paper: 13 };

// eslint-disable-next-line no-unused-vars
function loadJelly(bytes) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
    return [pointer, length];
  };
  // Views are made on demand: memory growth detaches the older ones.
  const f32 = ([p, n]) => new Float32Array(wasm.memory.buffer, p, n);
  const u32 = ([p, n]) => new Uint32Array(wasm.memory.buffer, p, n);
  return { wasm, alloc, f32, u32 };
}

// eslint-disable-next-line no-unused-vars
function createWorld(jelly, tetCell, skinCell) {
  const { wasm, alloc, f32, u32 } = jelly;
  const handle = wasm.jelly_new(tetCell, skinCell);
  const buffers = {
    counts: alloc(8), indices: alloc(LIMITS.indices), attributes: alloc(LIMITS.skin * 4), edges: alloc(LIMITS.edges),
    bodies: alloc(LIMITS.bodies * 4), skin: alloc(LIMITS.skin * 6), sim: alloc(LIMITS.sim * 3), dots: alloc(LIMITS.dots * 3),
    info: alloc(256), ray: alloc(6), hit: alloc(8),
  };
  return {
    memory: () => wasm.memory.buffer.byteLength,
    command: (name, value = 0) => wasm.jelly_command(handle, COMMAND[name], value),
    step: (substeps) => wasm.jelly_step(handle, substeps),
    drag: (x, y, z) => wasm.jelly_drag(handle, x, y, z),
    touch(kind, ray) {
      f32(buffers.ray).set(ray);
      wasm.jelly_touch(handle, kind, ...buffers.ray, ...buffers.hit);
      const h = f32(buffers.hit);
      return { hit: h[0] > 0, distance: h[1], body: h[2], point: [h[3], h[4], h[5]] };
    },
    statics() {
      wasm.jelly_static(handle, ...buffers.counts, ...buffers.indices, ...buffers.attributes, ...buffers.edges, ...buffers.bodies);
      const [skin, indices, sim, tets, bodies, edges] = u32(buffers.counts);
      return {
        skin, sim, tets, bodies,
        indices: u32(buffers.indices).slice(0, indices),
        attributes: f32(buffers.attributes).slice(0, skin * 4),
        edges: u32(buffers.edges).slice(0, edges),
        ranges: f32(buffers.bodies).slice(0, bodies * 4),
      };
    },
    read(skin, sim) {
      wasm.jelly_read(handle, ...buffers.skin, ...buffers.sim, ...buffers.dots, ...buffers.info);
      const info = f32(buffers.info).slice();
      return {
        info,
        skin: f32(buffers.skin).slice(0, skin * 6),
        sim: f32(buffers.sim).slice(0, sim * 3),
        dots: f32(buffers.dots).slice(0, info[0] * 3),
      };
    },
  };
}
