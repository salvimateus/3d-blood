// The physics runs here at a fixed step. When it is slower than real time, the game slows down.
const STEP = 1000 / 60;
let sim;
let paused = false;
let input = new Float32Array(32);
let pressed = 0;
let next = 0;
let stepTime = 0;

function post(events) {
  const state = sim.read();
  if (events) state.events = events;
  const buffers = [state.water, state.grains, state.goo, state.bodies, state.parts, state.hud, state.events, state.sdf, state.material, state.gasA, state.gasB]
    .filter(Boolean)
    .map((array) => array.buffer);
  state.stepTime = stepTime;
  self.postMessage(state, buffers);
}

function advance() {
  input[13] = pressed & 1023;
  // A click shorter than one step still counts.
  if (pressed & 1024) input[3] = 1;
  pressed = 0;
  const began = performance.now();
  sim.step(input, true);
  const took = performance.now() - began;
  stepTime = stepTime ? stepTime * 0.92 + took * 0.08 : took;
}

function tick() {
  const now = performance.now();
  if (!paused && now >= next) {
    advance();
    post();
    next = Math.max(next + STEP, now - STEP);
  }
  setTimeout(tick, paused ? 30 : Math.max(0, Math.min(next - performance.now(), STEP)));
}

self.onmessage = ({ data }) => {
  if (data.type === 'start') {
    sim = loadFx(data.bytes)(data.level);
    for (let i = 0; i < data.warm; i++) advance();
    sim.step(input, false);
    self.postMessage({ type: 'meta', ...sim.meta });
    post();
    next = performance.now();
    tick();
  } else if (data.type === 'input') {
    input = data.input;
    pressed |= data.pressed;
  } else if (data.type === 'pause') {
    paused = data.paused;
    next = performance.now();
  }
};
