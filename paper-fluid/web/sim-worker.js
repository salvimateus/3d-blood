// The physics runs here at its own fixed step and posts each state to the page.
let fluid;
let sim;
let input = new Float32Array(24);
let speed = 1;
let paused = false;
let next = 0;
let stepTime = 0;
let serial = 0;
let epoch = 0;

function post(run) {
  const began = performance.now();
  const state = sim.step(input, run);
  if (run) stepTime = performance.now() - began;
  serial += 1;
  self.postMessage(
    { type: 'state', ...state, serial, epoch, dt: input[16], stepTime },
    [state.particles.buffer, state.drops.buffer, state.bodies.buffer, state.obstacles.buffer, state.hud.buffer, state.jet.buffer],
  );
  // One-shot actions were consumed by this step.
  if (run) input[6] = input[7] = input[5] = input[21] = input[22] = 0;
}

function tick() {
  const interval = (input[16] * 1000) / speed;
  const now = performance.now();
  if (!paused && sim) {
    if (now >= next) {
      post(true);
      // A slow machine falls behind in time instead of piling up steps.
      next = Math.max(next + interval, now - interval);
    }
  }
  setTimeout(tick, Math.max(1, Math.min(next - performance.now(), 12)));
}

self.onmessage = ({ data }) => {
  if (data.type === 'start') {
    fluid = loadFluid(data.bytes);
    sim = fluid.simulation();
    input = new Float32Array(data.input);
    sim.load(data.scene, data.depth, data.mission);
    epoch = data.epoch;
    for (let i = 0; i < data.warm; i++) {
      if (data.warmInput) input.set(data.warmInput);
      sim.step(input, true);
    }
    input.set(data.input);
    post(false);
    paused = data.paused;
    next = performance.now();
    tick();
  } else if (data.type === 'input') {
    // Keep a pressed one-shot until a step has seen it.
    const shots = [5, 6, 7, 21, 22];
    const held = shots.map((i) => input[i]);
    input.set(data.values);
    shots.forEach((i, n) => { input[i] = Math.max(input[i], held[n]); });
    speed = data.speed;
  } else if (data.type === 'load') {
    sim.load(data.scene, data.depth, data.mission);
    epoch = data.epoch;
    input[5] = input[6] = input[7] = input[21] = input[22] = 0;
    post(false);
  } else if (data.type === 'pause') {
    paused = data.value;
    next = performance.now();
  } else if (data.type === 'steps') {
    for (let i = 0; i < data.count; i++) sim.step(input, true);
    post(true);
  }
};
