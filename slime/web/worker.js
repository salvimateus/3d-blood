// One script for the two workers: the first message says which part it runs.
let sim;
let mesher;

onmessage = ({ data }) => {
  if (data.type === 'sim') {
    sim = createSim(data.bytes, data.count);
    const statics = sim.statics();
    postMessage({ type: 'statics', ...statics }, [statics.models.buffer, statics.room.buffer, statics.uv.buffer]);
  } else if (data.type === 'mesher') {
    mesher = createMesher(data.bytes, data.count);
  } else if (data.type === 'frame') {
    const began = performance.now();
    for (const [command, x, y, z] of data.probes ?? []) sim.probe(command, x, y, z);
    const out = sim.step(data.input);
    const copy = {
      frame: out.frame.slice(),
      things: out.things.slice(0, out.frame[90] * 12),
      stamps: out.stamps.slice(0, out.frame[91] * 7),
      events: out.events.slice(0, out.frame[92] * 2),
      snap: out.snap.slice(),
    };
    postMessage({ type: 'state', ...copy, ms: performance.now() - began }, Object.values(copy).map((a) => a.buffer));
  } else if (data.type === 'mesh') {
    const began = performance.now();
    const mesh = mesher.build(data.snap);
    postMessage({ type: 'mesh', ...mesh, ms: performance.now() - began }, [mesh.verts.buffer, mesh.indices.buffer]);
  }
};
