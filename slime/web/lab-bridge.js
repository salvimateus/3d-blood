// Calls into the goo lab of the Blood module. Runs in the worker and in the Node tools.
function createLab(wasm, which) {
  const alloc = (length) => [wasm.blood_alloc(length * 4, 16) >>> 0, length];
  const f32 = ([pointer, length]) => new Float32Array(wasm.memory.buffer, pointer, length);
  const u32 = ([pointer, length]) => new Uint32Array(wasm.memory.buffer, pointer, length);
  const handle = wasm.slime_lab_new(which);
  const input = alloc(8);
  const info = alloc(16);
  const verts = alloc(90000 * 9);
  const indices = alloc(540000);
  const count = alloc(2);
  const empty = alloc(1);
  wasm.slime_lab_room(handle, ...empty, ...alloc(1), ...count);
  const [roomCount, glassCount] = u32(count);
  const room = alloc((roomCount + glassCount) * 10);
  const uv = alloc(roomCount * 2);
  wasm.slime_lab_room(handle, ...room, ...uv, ...count);
  return {
    roomCount,
    glassCount,
    room: () => ({ data: f32(room).slice(), uv: f32(uv).slice() }),
    step(values) {
      f32(input).set(values);
      wasm.slime_lab_frame(handle, ...input, ...verts, ...indices, ...info);
      const out = f32(info).slice();
      return { info: out, verts: f32(verts).subarray(0, out[0] * 9), indices: u32(indices).subarray(0, out[1]) };
    },
  };
}
