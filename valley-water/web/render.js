// Uploads buffers and issues WebGL2 draw calls. Meshes, places and matrices come from Blood.
function createRenderer(gl, wasm, quality, engine) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float targets');
  gl.getExtension('OES_texture_float_linear');
  const { nx, nz } = engine;
  const gpu = engine.gpu;
  const fx = gpu ? createGpuFx(gl, gpu, quality.particles) : null;
  // The GPU water is drawn with one vertex for every few cells; its normals still come from each cell.
  const stride = gpu ? Math.max(1, Math.round(nx / 2048)) : 1;
  const meshNx = quality.meshNx ?? nx;
  const dx = engine.sizes.lx / nx;
  const sun = normalize([0.42, 0.6, 0.62]);

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const UNITS = { uState: 0, uExtra: 1, uBed: 2, uNoise: 3, uShadow: 4, uScene: 5, uDepth: 6, uOcc: 7 };
  const programs = {};
  for (const [name, [vs, fs]] of Object.entries(SHADERS)) {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(program)}`);
    const places = new Map();
    const at = (u) => {
      if (!places.has(u)) places.set(u, gl.getUniformLocation(program, u));
      return places.get(u);
    };
    programs[name] = { program, at };
    gl.useProgram(program);
    for (const [u, unit] of Object.entries(UNITS)) gl.uniform1i(at(u), unit);
  }

  function takeMesh(id, detail = 0, spacing = 0) {
    const handle = wasm.valley_mesh(id, meshNx, meshNx / 2, detail, spacing);
    const info = lend(wasm, 2, Uint32Array);
    wasm.valley_mesh_info(handle, ...info.args);
    const [floats, count] = info.view;
    const verts = lend(wasm, Math.max(floats, 1));
    const indices = lend(wasm, Math.max(count, 1), Uint32Array);
    wasm.valley_mesh_take(handle, verts.args[0], floats, indices.args[0], count);
    const out = { verts: verts.view.slice(0, floats), indices: indices.view.slice(0, count) };
    wasm.blood_free(verts.args[0], verts.args[1] * 4);
    wasm.blood_free(indices.args[0], indices.args[1] * 4);
    wasm.blood_free(info.args[0], 8);
    return out;
  }

  const buffer = (target, data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const attribute = (location, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };
  function solid(mesh, places) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, mesh.verts);
    attribute(0, 3, 10, 0); attribute(1, 3, 10, 3); attribute(2, 3, 10, 6); attribute(3, 1, 10, 9);
    buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    if (places) {
      buffer(gl.ARRAY_BUFFER, places);
      attribute(4, 4, 6, 0, 1); attribute(5, 2, 6, 4, 1);
    }
    gl.bindVertexArray(null);
    return { vao, count: mesh.indices.length, instances: places ? places.length / 6 : 0 };
  }

  // Instances of two tree shapes share the list of places.
  const trees = takeMesh(11, 0, quality.treeSpacing).verts;
  const half = (parity) => new Float32Array(trees.filter((_, k) => Math.floor(k / 6) % 2 === parity));
  const meshes = {
    terrain: solid(takeMesh(0)),
    rocks: solid(takeMesh(1, quality.rockDetail)),
    dam: solid(takeMesh(2)),
    gate: solid(takeMesh(3)),
    wheel: solid(takeMesh(4)),
    log: solid(takeMesh(5)),
    boat: solid(takeMesh(6)),
    pineA: solid(takeMesh(7, quality.treeSides), half(0)),
    pineB: solid(takeMesh(8, quality.treeSides), half(1)),
    grass: solid(takeMesh(9), takeMesh(12, 0, quality.grassSpacing).verts),
    userRock: solid(takeMesh(10, quality.rockDetail)),
    hills: solid(takeMesh(13)),
    farTrees: solid(takeMesh(8, 7), takeMesh(14).verts),
  };

  // --- textures -----------------------------------------------------------
  const texture = (format, width, height, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, levels = 1) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const put = (t, width, height, format, type, data) => {
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, format, type, data);
  };
  const stateTex = gpu ? gpu.display : texture(gl.RGBA32F, nx, nz);
  const extraTex = gpu ? gpu.marks : texture(gl.RG32F, nx, nz);
  const bedTex = gpu ? gpu.bed : texture(gl.R32F, nx, nz);
  const noiseSize = 512;
  const noiseTex = texture(gl.RGBA8, noiseSize, noiseSize, gl.LINEAR, gl.REPEAT, 10);
  {
    const bytes = lend(wasm, noiseSize * noiseSize * 4, Uint8Array);
    wasm.valley_noise(noiseSize, ...bytes.args);
    put(noiseTex, noiseSize, noiseSize, gl.RGBA, gl.UNSIGNED_BYTE, bytes.view);
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  // --- shadow of the sun, drawn when the solid scene changes ---------------
  const shadowSize = Math.min(quality.shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const shadowTex = texture(gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const shadowFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  const shadowMatrix = sunMatrix(sun);

  // --- water, fall and drops -------------------------------------------------
  const TILE = gpu ? 32 : 16;
  const patch = gl.createVertexArray();
  let patchCount = 0;
  const tileBuffer = gl.createBuffer();
  let tileCount = 0;
  {
    const cells = new Float32Array((TILE + 1) * (TILE + 1) * 2);
    for (let j = 0; j <= TILE; j++) for (let i = 0; i <= TILE; i++) cells.set([i, j], (j * (TILE + 1) + i) * 2);
    const indices = [];
    for (let j = 0; j < TILE; j++) {
      for (let i = 0; i < TILE; i++) {
        const a = j * (TILE + 1) + i;
        indices.push(a, a + TILE + 1, a + 1, a + 1, a + TILE + 1, a + TILE + 2);
      }
    }
    patchCount = indices.length;
    gl.bindVertexArray(patch);
    buffer(gl.ARRAY_BUFFER, cells);
    attribute(0, 2, 2, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
    // The GPU water names no tiles, but the draw call still reads one for each patch.
    if (gpu) gl.bufferData(gl.ARRAY_BUFFER, 65536 * 8, gl.STATIC_DRAW);
    attribute(1, 2, 2, 0, 1);
    gl.bindVertexArray(null);
  }
  const fallVao = gl.createVertexArray();
  const fallBuffer = gl.createBuffer();
  const fallIndex = gl.createBuffer();
  let fallRows = 0;
  let fallCount = 0;
  gl.bindVertexArray(fallVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, fallBuffer);
  attribute(0, 4, 4, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fallIndex);
  const dropVao = gl.createVertexArray();
  const dropBuffer = gl.createBuffer();
  let dropCount = 0;
  gl.bindVertexArray(dropVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
  attribute(0, 4, 8, 0, 1); attribute(1, 4, 8, 4, 1);
  gl.bindVertexArray(null);
  const empty = gl.createVertexArray();

  // --- targets ----------------------------------------------------------------
  let target = null;
  let screen = [2, 2];
  function resize(canvasWidth, canvasHeight, scale = 1) {
    screen = [canvasWidth, canvasHeight];
    const width = Math.round(canvasWidth * scale);
    const height = Math.round(canvasHeight * scale);
    if (target) {
      target.delete();
    }
    const samples = Math.min(quality.samples, gl.getParameter(gl.MAX_SAMPLES));
    const msaa = gl.createFramebuffer();
    const colorBuffer = gl.createRenderbuffer();
    const depthBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, colorBuffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, width, height);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthBuffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorBuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuffer);
    const resolved = () => {
      const color = texture(gl.RGBA16F, width, height);
      const depth = texture(gl.DEPTH_COMPONENT24, width, height, gl.NEAREST);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      return { fbo, color, depth };
    };
    const opaque = resolved();
    const final = resolved();
    target = {
      width, height, msaa, opaque, final,
      delete() {
        gl.deleteRenderbuffer(colorBuffer); gl.deleteRenderbuffer(depthBuffer); gl.deleteFramebuffer(msaa);
        for (const r of [opaque, final]) { gl.deleteFramebuffer(r.fbo); gl.deleteTexture(r.color); gl.deleteTexture(r.depth); }
      },
    };
  }
  const resolve = (into) => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.msaa);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into.fbo);
    gl.blitFramebuffer(0, 0, target.width, target.height, 0, 0, target.width, target.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  };

  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

  let shadowStale = true;
  let rocks = new Float32Array(0);

  function draw(program, mesh, model = identity) {
    if (!mesh.count || (mesh.instances === 0 && program.instanced)) return;
    gl.uniformMatrix4fv(program.at('uModel'), false, model);
    gl.uniform1i(program.at('uInstanced'), mesh.instances ? 1 : 0);
    gl.bindVertexArray(mesh.vao);
    if (mesh.instances) gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0, mesh.instances);
    else gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  }

  // The gate and its wheel move with the opening; rocks and floating things have their own places.
  function solids(program, scene, grass) {
    draw(program, meshes.terrain);
    draw(program, meshes.rocks);
    draw(program, meshes.dam);
    draw(program, meshes.pineA);
    draw(program, meshes.pineB);
    // The camera alone sees the far things: the sun map covers only the valley.
    if (grass) {
      draw(program, meshes.grass);
      draw(program, meshes.hills);
      draw(program, meshes.farTrees);
    }
    draw(program, meshes.gate, move(0, scene.gate * 2.45, 0));
    const turn = scene.gate * 14;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    draw(program, meshes.wheel, new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 49.0, 28.75, 55, 1]));
    for (let k = 0; k < rocks.length; k += 7) {
      draw(program, meshes.userRock, new Float32Array([rocks[k + 3], 0, 0, 0, 0, rocks[k + 4], 0, 0, 0, 0, rocks[k + 5], 0, rocks[k], rocks[k + 1], rocks[k + 2], 1]));
    }
    for (let k = 0; k < scene.bodyCount; k++) {
      const o = k * 17;
      draw(program, scene.bodies[o + 16] ? meshes.boat : meshes.log, scene.bodies.subarray(o, o + 16));
    }
  }

  function common(name, scene) {
    const p = programs[name];
    gl.useProgram(p.program);
    gl.uniformMatrix4fv(p.at('uViewProj'), false, scene.camera.subarray(0, 16));
    gl.uniformMatrix4fv(p.at('uShadowMatrix'), false, shadowMatrix);
    gl.uniform3fv(p.at('uEye'), scene.camera.subarray(16, 19));
    gl.uniform3fv(p.at('uSun'), sun);
    gl.uniform3fv(p.at('uFocus'), scene.camera.subarray(30, 33));
    gl.uniform1f(p.at('uTime'), scene.time);
    gl.uniform4f(p.at('uGrid'), nx, nz, dx, 0);
    gl.uniform1f(p.at('uFine'), gpu ? 1 : 0);
    return p;
  }

  return {
    resize,
    water(state, extra) {
      if (gpu) return;
      put(stateTex, nx, nz, gl.RGBA, gl.FLOAT, state);
      put(extraTex, nx, nz, gl.RG, gl.FLOAT, extra);
    },
    bed(data) {
      if (!gpu) put(bedTex, nx, nz, gl.RED, gl.FLOAT, data);
      shadowStale = true;
    },
    particles: fx?.count ?? 0,
    rocks(list) { rocks = list; shadowStale = true; },
    tiles(list, count) {
      if (gpu) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 2), gl.DYNAMIC_DRAW);
      tileCount = count;
    },
    fall(points, rows) {
      gl.bindBuffer(gl.ARRAY_BUFFER, fallBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, points.subarray(0, rows * 17 * 4), gl.DYNAMIC_DRAW);
      if (rows !== fallRows) {
        fallRows = rows;
        const indices = [];
        for (let k = 0; k + 1 < rows; k++) {
          for (let s = 0; s < 16; s++) {
            const a = k * 17 + s;
            indices.push(a, a + 17, a + 1, a + 1, a + 17, a + 18);
          }
        }
        fallCount = indices.length;
        gl.bindVertexArray(fallVao);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
        gl.bindVertexArray(null);
      }
    },
    drops(data, count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 8), gl.DYNAMIC_DRAW);
      dropCount = count;
    },
    shadowStale() { shadowStale = true; },
    render(scene) {
      const { width, height } = target;
      if (gpu) {
        gpu.show();
        fx.update(scene.step);
      }
      bind(0, stateTex); bind(1, extraTex); bind(2, bedTex); bind(3, noiseTex);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      if (shadowStale) {
        shadowStale = false;
        bind(4, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
        gl.viewport(0, 0, shadowSize, shadowSize);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const p = common('shadow', scene);
        gl.uniformMatrix4fv(p.at('uViewProj'), false, shadowMatrix);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.5, 4);
        solids(p, { ...scene, bodyCount: 0 }, false);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }
      bind(4, shadowTex);
      bind(5, null); bind(6, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.msaa);
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      solids(common('solid', scene), scene, true);
      {
        const p = common('sky', scene);
        gl.uniform3fv(p.at('uRight'), scene.camera.subarray(19, 22));
        gl.uniform3fv(p.at('uUp'), scene.camera.subarray(22, 25));
        gl.uniform3fv(p.at('uForward'), scene.camera.subarray(25, 28));
        gl.uniform2fv(p.at('uTan'), scene.camera.subarray(28, 30));
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      resolve(target.opaque);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.msaa);
      bind(5, target.opaque.color);
      bind(6, target.opaque.depth);
      if (tileCount || gpu) {
        const p = common('water', scene);
        const across = nx / (TILE * stride);
        gl.uniform1i(p.at('uCull'), gpu ? 1 : 0);
        gl.uniform1i(p.at('uStride'), stride);
        gl.uniform1i(p.at('uAcross'), across);
        if (gpu) bind(7, gpu.occupancy);
        gl.uniform2f(p.at('uScreen'), width, height);
        gl.uniform2f(p.at('uNearFar'), 0.5, 700);
        gl.uniform1f(p.at('uLip'), (Math.floor(120 / dx - 0.5) + 0.5) * dx);
        gl.uniform1i(p.at('uReflect'), quality.reflect ? 1 : 0);
        gl.bindVertexArray(patch);
        gl.drawElementsInstanced(gl.TRIANGLES, patchCount, gl.UNSIGNED_SHORT, 0, gpu ? across * (nz / (TILE * stride)) : tileCount);
      }
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      if (fallRows > 1) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        common('fall', scene);
        gl.bindVertexArray(fallVao);
        gl.drawElements(gl.TRIANGLES, fallCount, gl.UNSIGNED_INT, 0);
      }
      if (dropCount) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const p = common('drops', scene);
        gl.uniform2f(p.at('uScreen'), width, height);
        gl.uniform2f(p.at('uNearFar'), 0.5, 700);
        gl.bindVertexArray(dropVao);
        gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, dropCount);
      }
      if (fx) {
        const uniforms = (program) => {
          gl.useProgram(program.program);
          gl.uniformMatrix4fv(program.at('uViewProj'), false, scene.camera.subarray(0, 16));
          gl.uniformMatrix4fv(program.at('uShadowMatrix'), false, shadowMatrix);
          gl.uniform3fv(program.at('uEye'), scene.camera.subarray(16, 19));
          gl.uniform3fv(program.at('uSun'), sun);
          gl.uniform1f(program.at('uTime'), scene.time);
        };
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        bind(0, null); bind(1, null);
        fx.drawParticles(uniforms, width, height);
        gl.disable(gl.DEPTH_TEST);
        fx.drawMist(uniforms, scene.camera, engine.info.fallFlow);
        gl.enable(gl.DEPTH_TEST);
        bind(0, stateTex); bind(1, extraTex);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      resolve(target.final);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, screen[0], screen[1]);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(programs.post.program);
      bind(5, target.final.color);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };

  function normalize(v) {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  }
  // An orthographic view from the sun over the whole valley.
  function sunMatrix(s) {
    const right = normalize([s[2], 0, -s[0]]);
    const up = [s[1] * right[2] - s[2] * right[1], s[2] * right[0] - s[0] * right[2], s[0] * right[1] - s[1] * right[0]];
    const min = [1e9, 1e9, 1e9];
    const max = [-1e9, -1e9, -1e9];
    for (const x of [0, 220]) {
      for (const y of [-2, 38]) {
        for (const z of [0, 110]) {
          [right, up, s].forEach((axis, k) => {
            const d = x * axis[0] + y * axis[1] + z * axis[2];
            min[k] = Math.min(min[k], d);
            max[k] = Math.max(max[k], d);
          });
        }
      }
    }
    const scale = min.map((m, k) => 2 / (max[k] - m));
    scale[2] = -scale[2];
    const shift = [0, 1, 2].map((k) => (k === 2 ? 1 : -1) * (max[k] + min[k]) / (max[k] - min[k]));
    shift[0] = -(max[0] + min[0]) / (max[0] - min[0]);
    shift[1] = -(max[1] + min[1]) / (max[1] - min[1]);
    shift[2] = (max[2] + min[2]) / (max[2] - min[2]);
    const axes = [right, up, s];
    return new Float32Array([
      axes[0][0] * scale[0], axes[1][0] * scale[1], axes[2][0] * scale[2], 0,
      axes[0][1] * scale[0], axes[1][1] * scale[1], axes[2][1] * scale[2], 0,
      axes[0][2] * scale[0], axes[1][2] * scale[1], axes[2][2] * scale[2], 0,
      shift[0], shift[1], shift[2], 1,
    ]);
  }
}
