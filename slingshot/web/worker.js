// Runs the Blood simulation: in a worker, or on the page where a worker is not allowed.
/* global WASM */

// First instance of each mesh in the Blood output, see draw.blood.
const MESH_AT = [0, 2200, 3600, 3664, 3696];
const SIZES = { input: 18, out: 3760 * 16, verts: 4000 * 9, particles: 700 * 12, camera: 48, counts: 8, events: 40 * 4, hud: 130, indices: 40000 };
const REPLAY_FRAMES = 720;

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
  // Views are made on demand: memory growth detaches the older ones.
  const f32 = ([p, n]) => new Float32Array(wasm.memory.buffer, p, n);
  const u32 = ([p, n]) => new Uint32Array(wasm.memory.buffer, p, n);
  const b = Object.fromEntries(Object.entries(SIZES).map(([name, size]) => [name, alloc(size)]));

  let handle = 0;
  let dirty = -1;
  let record = [];
  let recording = false;
  let shot = -1;
  let replay = null;

  function meshes() {
    const vertices = alloc(60000);
    const indices = alloc(30000);
    const ranges = alloc(16);
    const floats = wasm.sling_meshes(...vertices, ...indices, ...ranges);
    const r = u32(ranges).slice(0, 10);
    return { vertices: f32(vertices).slice(0, floats), indices: u32(indices).slice(0, r[8] + r[9]), ranges: r };
  }

  function picture(ms) {
    const counts = u32(b.counts);
    const out = f32(b.out);
    const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    const instances = new Float32Array(total * 16);
    let at = 0;
    for (let m = 0; m < 5; m++) {
      instances.set(out.subarray(MESH_AT[m] * 16, (MESH_AT[m] + counts[m]) * 16), at);
      at += counts[m] * 16;
    }
    return {
      instances,
      counts: counts.slice(0, 7),
      particles: f32(b.particles).slice(0, counts[5] * 12),
      verts: f32(b.verts).slice(0, counts[6] * 9),
      camera: f32(b.camera).slice(),
      hud: f32(b.hud).slice(),
      ms,
    };
  }

  function jellyIndices(view) {
    if (view.hud[19] === dirty) return;
    dirty = view.hud[19];
    const count = wasm.sling_jelly(handle, ...b.indices);
    view.indices = u32(b.indices).slice(0, count);
  }

  function send(view, events) {
    view.events = events;
    view.type = 'frame';
    const transfer = [view.instances.buffer, view.particles.buffer, view.camera.buffer, view.hud.buffer];
    post(view, transfer);
  }

  // The live stage has its own jelly meshes, which go out again after a replay.
  function stopReplay() {
    replay = null;
    dirty = -1;
  }

  // The last shot again, seen from another side.
  function playReplay(input) {
    const frame = record[Math.floor(replay.at)];
    if (!frame) {
      stopReplay();
      return false;
    }
    replay.at += input[0] * 60 * frame.hud[12];
    const t = replay.at / Math.max(record.length, 1);
    // A second angle that holds still, so that only the blocks move.
    wasm.sling_view(handle, 0.4, 0.42, input[16], frame.camera[19], ...b.camera);
    const view = { ...frame, instances: frame.instances.slice(), particles: frame.particles.slice(), camera: f32(b.camera).slice(), hud: frame.hud.slice() };
    view.replay = Math.min(1, t);
    if (frame.indices) view.indices = frame.indices;
    send(view, []);
    return true;
  }

  return (message) => {
    if (message.type === 'init') {
      handle = wasm.sling_new(message.level, message.method);
      if (!handle) throw new Error('the stage did not load');
      post({ type: 'ready', meshes: meshes() });
      return;
    }
    if (message.type === 'replay') {
      if (replay) stopReplay();
      else if (record.length > 10) replay = { at: 0 };
      return;
    }
    const input = message.input;
    if (replay) {
      // A shot, a press or a new stage ends it.
      if (input[4] || input[5] || input[13] || input[14] - 1 !== record[0].hud[0]) stopReplay();
      else if (playReplay(input)) return;
    }
    f32(b.input).set(input);
    const start = performance.now();
    const count = wasm.sling_frame(handle, ...b.input, ...b.out, ...b.verts, ...b.particles, ...b.camera, ...b.counts, ...b.events, ...b.hud);
    const view = picture(performance.now() - start);
    const events = Array.from(f32(b.events).subarray(0, count * 4));
    jellyIndices(view);
    const state = view.hud[1];
    const used = view.hud[20];
    if (used !== shot) {
      shot = used;
      if (used > 0) {
        record = [];
        recording = true;
      }
    }
    if (input[13] || used === 0) recording = false;
    if (recording) {
      const copy = { ...view, instances: view.instances.slice(), particles: view.particles.slice(), camera: view.camera.slice(), hud: view.hud.slice() };
      if (!record.length) copy.indices = u32(b.indices).slice(0, wasm.sling_jelly(handle, ...b.indices));
      record.push(copy);
      // The replay ends when the field is calm again.
      if (record.length >= REPLAY_FRAMES || (state !== 1 && view.hud[14] < 2 && record.length > 90)) recording = false;
    }
    view.canReplay = !recording && record.length > 10;
    send(view, events);
  };
}

if (typeof document === 'undefined') {
  let host = null;
  self.onmessage = (event) => {
    host ??= createHost((data, transfer) => self.postMessage(data, transfer ?? []));
    host(event.data);
  };
}
