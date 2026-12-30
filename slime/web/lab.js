// The test room of the body: the simulation and the mesh run in a worker, the page only draws.
const params = new URLSearchParams(location.search);
const CASE = Number(params.get('case') ?? 0);
const canvas = document.querySelector('canvas');
const note = document.querySelector('p');

const WORKER_MAIN = `
let lab;
onmessage = ({ data }) => {
  if (data.type === 'start') {
    const wasm = new WebAssembly.Instance(new WebAssembly.Module(data.bytes), {}).exports;
    wasm.__wasm_call_ctors?.();
    lab = createLab(wasm, data.which);
    const room = lab.room();
    postMessage({ type: 'room', data: room.data, uv: room.uv, glass: lab.glassCount }, [room.data.buffer, room.uv.buffer]);
  } else {
    const began = performance.now();
    const out = lab.step(data.input);
    const verts = out.verts.slice();
    const indices = out.indices.slice();
    postMessage({ type: 'frame', info: out.info, verts, indices, ms: performance.now() - began }, [verts.buffer, indices.buffer, out.info.buffer]);
  }
};`;

// Scripted input of each case: [until seconds, move x, move z, jump].
const SCRIPTS = {
  0: [[1.5, 0, 0], [4.6, -1, 0], [6.5, 0, 0], [8, 1, 0.15]],
  7: [[20, 0, 0]],
  1: [[1, 0, 0], [2.4, -1, 0], [4.5, 0, 0], [6, -1, 0]],
  2: [[1, 0, 0], [2.5, 1, 0], [6, 0, 0], [10, 1, 0]],
  3: [[1, 0, 0], [16, 1, 0]],
  4: [[1, 0, 0], [16, -1, 0]],
  5: [[20, 0, 0]],
  6: [[1, 0, 0], [3, 0.15, 1], [6, -1, 0.1], [9, 0, -1], [20, 1, 0]],
};

const main = () => {
  const gl = canvas.getContext('webgl2', { antialias: false });
  gl.getExtension('EXT_color_buffer_float');
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const source = [WORKER_SOURCE, WORKER_MAIN].join('\n');
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  const view = createGooRenderer(gl, canvas, SHADERS);
  const keys = new Set();
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  let yaw = Number(params.get('yaw') ?? 0) * Math.PI / 180;
  let pitch = Number(params.get('pitch') ?? 35) * Math.PI / 180;
  let distance = Number(params.get('dist') ?? 5);
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => (drag = [e.clientX, e.clientY]));
  addEventListener('pointerup', () => (drag = null));
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw -= (e.clientX - drag[0]) * 0.006;
    pitch = Math.min(1.4, Math.max(0.05, pitch + (e.clientY - drag[1]) * 0.006));
    drag = [e.clientX, e.clientY];
  });
  canvas.addEventListener('wheel', (e) => (distance = Math.min(12, Math.max(1.5, distance * Math.exp(e.deltaY * 0.001)))));

  let frame = null;
  let busy = true;
  let simulated = 0;
  let previous = performance.now();
  const lab = (window.lab = { fps: 0, ms: 0, time: 0, info: null, auto: params.has('auto'), hold: null });
  worker.onmessage = ({ data }) => {
    if (data.type === 'room') view.room(data.data, data.uv, data.glass);
    else {
      frame = data;
      lab.info = data.info;
      lab.ms += (data.ms - lab.ms) * 0.05;
      lab.verts = data.info[0];
      lab.tris = data.info[1] / 3;
    }
    busy = false;
  };
  worker.onerror = (e) => console.error(e.message);
  worker.postMessage({ type: 'start', bytes, which: CASE });
  let frames = 0;
  let since = previous;
  const camera = [0, 0.5, 0];
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    if (!busy) {
      busy = true;
      const step = lab.auto ? 1 / 60 : dt;
      simulated += step;
      lab.time = simulated;
      let input;
      if (lab.hold !== null && simulated >= lab.hold) input = null;
      else if (lab.auto) {
        const line = (SCRIPTS[CASE] ?? []).find((l) => simulated < l[0]) ?? [0, 0, 0];
        input = [step, line[1], line[2], line[3] ?? 0, 0, 0];
      } else {
        let x = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
        let y = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
        const s = Math.sin(yaw);
        const c = Math.cos(yaw);
        input = [step, x * c - y * s, -x * s - y * c, keys.has('Space') ? 1 : 0, keys.has('KeyC') ? 1 : 0, keys.has('ShiftLeft') ? 1 : 0];
        keys.delete('Space');
        keys.delete('ShiftLeft');
      }
      if (input) worker.postMessage({ type: 'step', input });
      else {
        busy = false;
        simulated -= step;
      }
    }
    if (!frame) return;
    for (let i = 0; i < 3; i++) camera[i] += (frame.info[2 + i] - camera[i]) * 0.1;
    const fixed = params.get('look')?.split(',').map(Number);
    view.draw(frame, fixed ?? camera, yaw, pitch, distance, now / 1000);
    note.textContent = `${lab.fps.toFixed(0)} fps · simulação ${lab.ms.toFixed(1)} ms · ${frame.info[8]} partículas · WASD, Espaço, C, Shift`;
    frames++;
    if (now - since >= 1000) {
      lab.fps = (frames * 1000) / (now - since);
      frames = 0;
      since = now;
    }
  };
  requestAnimationFrame(loop);
};
main();
