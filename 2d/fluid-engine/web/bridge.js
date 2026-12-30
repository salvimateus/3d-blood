// Loads the WASM and wraps each export around buffers that stay allocated. No physics here.
function loadFx(bytes) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  wasm.__wasm_call_ctors?.();
  const alloc = (length, Type) => {
    const size = Math.max(1, length) * 4;
    const pointer = wasm.blood_alloc(size, 16) >>> 0;
    if (!pointer) throw new Error('out of memory');
    new Uint8Array(wasm.memory.buffer, pointer, size).fill(0);
    // Views are made on demand, because growth of the memory detaches them.
    return { args: [pointer, length], get view() { return new Type(wasm.memory.buffer, pointer, length); } };
  };

  return (level) => {
    const handle = wasm.fx_new(level);
    const sizes = alloc(16, Uint32Array);
    wasm.fx_sizes(handle, ...sizes.args);
    const [width, height, water, grains, goo, millimetresX, millimetresY, cell, gas] = sizes.view;
    const gasA = alloc(gas ? width * height * 4 : 1, Float32Array);
    const gasB = alloc(gas ? width * height * 4 : 1, Float32Array);
    const input = alloc(32, Float32Array);
    const hud = alloc(48, Float32Array);
    const events = alloc(72, Float32Array);
    const counts = alloc(8, Uint32Array);
    const waterOut = alloc(water * 2, Uint32Array);
    const grainOut = alloc(grains * 4, Float32Array);
    const gooOut = alloc(goo * 4, Float32Array);
    const bodyOut = alloc((gas ? 1200 : 96) * 8, Float32Array);
    const partOut = alloc((gas ? 1200 : 512) * 8, Float32Array);
    const sdf = alloc(width * height, Float32Array);
    const material = alloc(width * height, Uint32Array);
    let version = 0;
    return {
      meta: { gridW: width, gridH: height, width: millimetresX / 1000, height: millimetresY / 1000, h: cell / 100000, water, grains, goo },
      step(values, run) {
        input.view.set(values);
        wasm.fx_step(handle, ...input.args, run ? 1 : 0, ...hud.args, ...events.args, ...counts.args);
      },
      read() {
        const [waterCount, grainCount, gooCount, bodyCount, partCount, eventCount, terrain] = counts.view;
        wasm.fx_read(handle, ...waterOut.args, ...grainOut.args, ...gooOut.args, ...bodyOut.args, ...partOut.args);
        const state = {
          waterCount, grainCount, gooCount, bodyCount, partCount,
          water: waterOut.view.slice(0, waterCount * 2),
          grains: grainOut.view.slice(0, grainCount * 4),
          goo: gooOut.view.slice(0, gooCount * 4),
          bodies: bodyOut.view.slice(0, bodyCount * 8),
          parts: partOut.view.slice(0, partCount * 8),
          hud: hud.view.slice(),
          events: events.view.slice(0, eventCount * 3),
        };
        if (gas) {
          wasm.fx_gas(handle, ...gasA.args, ...gasB.args);
          state.gasA = gasA.view.slice();
          state.gasB = gasB.view.slice();
        }
        if (terrain !== version) {
          version = terrain;
          wasm.fx_terrain(handle, ...sdf.args, ...material.args);
          state.sdf = sdf.view.slice();
          state.material = Uint8Array.from(material.view);
        }
        return state;
      },
    };
  };
}
