// Loads the WASM and wraps each export around buffers that stay allocated. No mathematics here.
// The same source runs in the page, in both workers and in Node.
function loadFluid(bytes) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length, Type) => {
    const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
    // Views are made on demand, because growth of the memory detaches them.
    return { args: [pointer, length], get view() { return new Type(wasm.memory.buffer, pointer, length); } };
  };
  const sizes = alloc(16, Uint32Array);
  wasm.fluid_sizes(...sizes.args);
  const [capacity, particleFloats, dropFloats, bodyFloats, obstacleFloats, hudFloats, inputs, viewFloats, vertexFloats, indexCount, nx, ny, nz, jetFloats] = sizes.view;

  return {
    capacity, inputs,
    grid: [nx, ny, nz],
    simulation() {
      const handle = wasm.fluid_new();
      const input = alloc(inputs, Float32Array);
      const particles = alloc(particleFloats, Float32Array);
      const drops = alloc(dropFloats, Float32Array);
      const bodies = alloc(bodyFloats, Float32Array);
      const obstacles = alloc(obstacleFloats, Float32Array);
      const hud = alloc(hudFloats, Float32Array);
      const jet = alloc(jetFloats, Float32Array);
      const counts = alloc(4, Uint32Array);
      return {
        load(scene, depth, mission) { wasm.fluid_load(handle, scene, depth, mission ? 1 : 0); },
        step(values, run) {
          input.view.set(values);
          wasm.fluid_step(handle, ...input.args, run ? 1 : 0, ...particles.args, ...drops.args, ...bodies.args, ...obstacles.args, ...hud.args, ...jet.args, ...counts.args);
          const [count, dropCount, bodyCount, obstacleCount] = counts.view;
          return {
            count,
            particles: particles.view.slice(0, count * 6),
            drops: drops.view.slice(0, dropCount * 8),
            bodies: bodies.view.slice(0, bodyCount * 12),
            obstacles: obstacles.view.slice(0, obstacleCount * 8),
            hud: hud.view.slice(),
            jet: jet.view.slice(),
          };
        },
      };
    },
    mesher() {
      const handle = wasm.fluid_surface_new();
      const particles = alloc(particleFloats, Float32Array);
      const verts = alloc(vertexFloats, Float32Array);
      const indices = alloc(indexCount, Uint32Array);
      const drops = alloc(8 * 12000, Float32Array);
      const counts = alloc(3, Uint32Array);
      return {
        build(values, count, back, blend) {
          particles.view.set(values.subarray(0, count * 6));
          wasm.fluid_surface(handle, ...particles.args, count, back, blend, ...verts.args, ...indices.args, ...drops.args, ...counts.args);
          const [vertexCount, written, dropCount] = counts.view;
          return {
            vertexCount, indexCount: written, dropCount,
            verts: verts.view.slice(0, vertexCount * 8),
            indices: indices.view.slice(0, written),
            drops: drops.view.slice(0, dropCount * 8),
          };
        },
      };
    },
    model(id) {
      const counts = alloc(2, Uint32Array);
      const none = alloc(1, Float32Array);
      wasm.fluid_model(id, none.args[0], 0, none.args[0], 0, ...counts.args);
      const [vertexLength, indexLength] = counts.view;
      const verts = alloc(vertexLength, Float32Array);
      const indices = alloc(indexLength, Uint32Array);
      wasm.fluid_model(id, ...verts.args, ...indices.args, ...counts.args);
      const result = { verts: verts.view.slice(), indices: indices.view.slice() };
      wasm.blood_free(verts.args[0], vertexLength * 4);
      wasm.blood_free(indices.args[0], indexLength * 4);
      return result;
    },
    // The water outside the tank and the cap, for one drawn frame.
    outside() {
      const jet = alloc(jetFloats, Float32Array);
      const params = alloc(6, Float32Array);
      const verts = alloc(8 * 3000, Float32Array);
      const indices = alloc(18000, Uint32Array);
      const pose = alloc(34, Float32Array);
      const counts = alloc(3, Uint32Array);
      return (state, values) => {
        jet.view.set(state);
        params.view.set(values);
        wasm.fluid_outside(...jet.args, ...params.args, ...verts.args, ...indices.args, ...pose.args, ...counts.args);
        const [vertexCount, jetIndices, indexCount] = counts.view;
        return {
          jetIndices, indexCount,
          verts: verts.view.subarray(0, vertexCount * 8),
          indices: indices.view.subarray(0, indexCount),
          pose: pose.view,
        };
      };
    },
    camera() {
      const input = alloc(10, Float32Array);
      const out = alloc(viewFloats, Float32Array);
      return (values) => {
        input.view.set(values);
        wasm.fluid_view(...input.args, ...out.args);
        return out.view;
      };
    },
  };
}
if (typeof module !== 'undefined') module.exports = { loadFluid };
