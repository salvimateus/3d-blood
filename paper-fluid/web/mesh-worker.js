// Builds the water surface for the moment that the page is about to draw.
let mesher;
let particles = null;
let count = 0;

self.onmessage = ({ data }) => {
  if (data.type === 'start') {
    mesher = loadFluid(data.bytes).mesher();
  } else if (data.type === 'particles') {
    particles = data.particles;
    count = data.count;
  } else if (data.type === 'build' && particles) {
    const began = performance.now();
    const mesh = mesher.build(particles, count, data.back, data.blend);
    self.postMessage(
      { ...mesh, id: data.id, time: performance.now() - began },
      [mesh.verts.buffer, mesh.indices.buffer, mesh.drops.buffer],
    );
  }
};
