// The physics host: runs in a Blob worker, or on the page when a worker is not available.
/* global loadJelly, createWorld */

// eslint-disable-next-line no-unused-vars
function createHost(post) {
  let world = null;
  let jelly = null;
  let sizes = null;

  const sendStatics = () => {
    const statics = world.statics();
    sizes = statics;
    post({ type: 'statics', statics });
  };
  const sendState = (stepMs, substeps) => {
    const state = world.read(sizes.skin, sizes.sim);
    post({ type: 'state', state, stepMs, substeps, memory: world.memory() }, [state.info.buffer, state.skin.buffer, state.sim.buffer, state.dots.buffer]);
  };

  return (message) => {
    try {
      if (message.type === 'init') {
        jelly = loadJelly(message.bytes);
        world = createWorld(jelly, message.tetCell, message.skinCell);
        for (const [name, value] of message.commands) world.command(name, value);
        sendStatics();
        if (message.warm) world.step(message.warm);
        sendState(0, 0);
      } else if (message.type === 'step') {
        if (message.drag) world.drag(...message.drag);
        const started = performance.now();
        if (message.substeps) world.step(message.substeps);
        sendState(performance.now() - started, message.substeps);
      } else if (message.type === 'command') {
        world.command(message.name, message.value);
        if (['reset', 'add', 'empty', 'paper'].includes(message.name)) sendStatics();
        sendState(0, 0);
      } else if (message.type === 'touch') {
        post({ type: 'touched', kind: message.kind, serial: message.serial, result: world.touch(message.kind, message.ray) });
      }
    } catch (error) {
      post({ type: 'error', message: String(error && error.stack ? error.stack : error) });
    }
  };
}

if (typeof document === 'undefined') {
  const handle = createHost((data, transfer) => postMessage(data, transfer ?? []));
  onmessage = (event) => handle(event.data);
}
