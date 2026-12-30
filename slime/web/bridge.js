// Calls into the Blood module. The same code runs in both workers and in the Node tools.
const INPUT = ['dt', 'moveX', 'moveY', 'lookX', 'lookY', 'zoom', 'jump', 'dash', 'aim', 'spit', 'flat', 'checkpoint', 'restart', 'aspect', 'stalks'];

function instance(bytes) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length) => [wasm.blood_alloc(length * 4, 16) >>> 0, length];
  const f32 = ([pointer, length]) => new Float32Array(wasm.memory.buffer, pointer, length);
  const u32 = ([pointer, length]) => new Uint32Array(wasm.memory.buffer, pointer, length);
  return { wasm, alloc, f32, u32 };
}

function createSim(bytes, count) {
  const { wasm, alloc, f32, u32 } = instance(bytes);
  const handle = wasm.slime_new(count);
  const input = alloc(16);
  const out = { frame: alloc(96), things: alloc(64 * 12), stamps: alloc(200 * 7), events: alloc(64), snap: alloc(12 + count * 15 + 110 * 6 + 32 * 4) };
  const probe = alloc(8);
  const countsAt = alloc(4);
  wasm.slime_counts(handle, ...countsAt);
  const [modelVertices, modelRanges, roomVertices, glassVertices] = u32(countsAt);
  return {
    counts: { modelVertices, modelRanges, roomVertices, glassVertices },
    statics() {
      const at = [alloc(modelVertices * 10), alloc(modelRanges * 2), alloc((roomVertices + glassVertices) * 10), alloc(roomVertices * 2)];
      wasm.slime_static(handle, ...at.flat());
      return { models: f32(at[0]).slice(), ranges: u32(at[1]).slice(), room: f32(at[2]).slice(), uv: f32(at[3]).slice(), roomVertices, glassVertices };
    },
    step(values) {
      const view = f32(input);
      for (let i = 0; i < INPUT.length; i++) view[i] = Number(values[INPUT[i]] ?? 0);
      wasm.slime_frame(handle, ...input, ...out.frame, ...out.things, ...out.stamps, ...out.events, ...out.snap);
      const frame = f32(out.frame);
      return { frame, things: f32(out.things), stamps: f32(out.stamps), events: f32(out.events), snap: f32(out.snap).subarray(0, frame[93]) };
    },
    probe(command = 0, x = 0, y = 0, z = 0) {
      wasm.slime_probe(handle, command, x, y, z, ...probe);
      const [cx, cy, cz, radius, inside, keys, under] = f32(probe);
      return { x: cx, y: cy, z: cz, radius, inside, keys, under };
    },
  };
}

function createMesher(bytes, count) {
  const { wasm, alloc, f32, u32 } = instance(bytes);
  const handle = wasm.slime_mesher(count);
  const data = alloc(12 + count * 15 + 110 * 6 + 32 * 4);
  const verts = alloc(90000 * 9);
  const indices = alloc(540000);
  const counts = alloc(2);
  return {
    build(snap) {
      f32(data).set(snap);
      wasm.slime_mesh(handle, data[0], snap.length, ...verts, ...indices, ...counts);
      const [v, i] = u32(counts);
      return { verts: f32(verts).slice(0, v * 9), indices: u32(indices).slice(0, i) };
    },
  };
}
