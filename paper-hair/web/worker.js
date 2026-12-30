// Runs the Blood module: builds the mannequin and the grooms, then one frame per message.
/* global WASM */
const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
wasm.__wasm_call_ctors?.();

const alloc = (length) => {
  const pointer = wasm.blood_alloc(length * 4, 16) >>> 0;
  if (!pointer) throw new Error('out of memory');
  new Uint8Array(wasm.memory.buffer, pointer, length * 4).fill(0);
  return [pointer, length];
};
const f32 = ([pointer, length]) => new Float32Array(wasm.memory.buffer, pointer, length);
const u32 = ([pointer, length]) => new Uint32Array(wasm.memory.buffer, pointer, length);

let buffers = null;

function init(guides, cell) {
  const sizes = alloc(16);
  wasm.hair_sizes(guides, ...sizes);
  const [stateFloats, restFloats, scratch, grid, guideFloats, sceneFloats, uniformFloats, inputFloats, mapWidth, mapHeight, styles, points, rootFloats, mapFloats, maxVerts, maxIndices] = u32(sizes);
  const verts = alloc(maxVerts * 9);
  const indices = alloc(maxIndices);
  const counts = alloc(2);
  wasm.hair_bust(cell, ...verts, ...indices, ...counts);
  const [vertexCount, indexCount] = u32(counts);
  const rest = alloc(restFloats);
  const roots = alloc(rootFloats);
  const maps = alloc(mapFloats);
  wasm.hair_build(guides, ...rest, ...roots, ...maps);
  buffers = {
    state: alloc(sceneFloats), input: alloc(inputFloats), uniforms: alloc(uniformFloats), rest,
    x: alloc(stateFloats), v: alloc(stateFloats), before: alloc(stateFloats), restNow: alloc(stateFloats + stateFloats / 3),
    scratch: alloc(scratch), grid: alloc(grid), guides: alloc(guideFloats),
  };
  const fields = alloc(wasm.hair_field_floats());
  wasm.hair_fields(...fields);
  buffers.fields = fields;
  const skin = f32(fields).slice();
  const mesh = { verts: f32(verts).slice(0, vertexCount * 9), indices: u32(indices).slice(0, indexCount) };
  const out = { type: 'ready', guides, points, mapWidth, mapHeight, styles, mesh, roots: f32(roots).slice(), maps: f32(maps).slice(), skin };
  postMessage(out, [mesh.verts.buffer, mesh.indices.buffer, out.roots.buffer, out.maps.buffer, skin.buffer]);
}

function frame(values) {
  const b = buffers;
  f32(b.input).set(values);
  const started = performance.now();
  wasm.hair_frame(...b.state, ...b.input, ...b.uniforms, ...b.rest, ...b.fields, ...b.x, ...b.v, ...b.before, ...b.restNow, ...b.scratch, ...b.grid, ...b.guides);
  const ms = performance.now() - started;
  const uniforms = f32(b.uniforms).slice();
  const guides = f32(b.guides).slice();
  postMessage({ type: 'frame', uniforms, guides, ms }, [uniforms.buffer, guides.buffer]);
}

onmessage = ({ data }) => {
  try {
    if (data.type === 'init') init(data.guides, data.cell);
    else frame(data.input);
  } catch (error) {
    postMessage({ type: 'error', message: String(error?.stack ?? error) });
  }
};
