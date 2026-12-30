// WebGL2: uploads what Blood wrote and issues the draw calls.
const SHADOW_SIZE = 2048;

function createRenderer(canvas, meshes, surfaceSide) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;

  const program = (vert, frag, shadowed = false) => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, SHADERS[vert]], [gl.FRAGMENT_SHADER, (shadowed ? SHADERS['shadowmap.glsl'] : '') + SHADERS[frag]]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, `#version 300 es\n${SHADERS['common.glsl']}\n${source}`);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${frag}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${frag}: ${gl.getProgramInfoLog(p)}`);
    const locations = new Map();
    p.at = (name) => {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name));
      return locations.get(name);
    };
    return p;
  };

  const programs = {
    grain: program('grain.vert', 'grain.frag', true),
    grainShadow: program('grain.vert', 'grain_shadow.frag'),
    mesh: program('mesh.vert', 'mesh.frag', true),
    meshShadow: program('mesh.vert', 'depth.frag'),
    ground: program('quad.vert', 'ground.frag', true),
    water: program('quad.vert', 'water.frag'),
    puff: program('puff.vert', 'puff.frag'),
    sky: program('sky.vert', 'sky.frag'),
    sand: program('surface.vert', 'surface.frag', true),
    sandShadow: program('surface.vert', 'depth.frag'),
  };

  const array = (buffer, layout, stride, divisor) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    layout.forEach(([size, offset], at) => {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(at, divisor);
    });
    gl.bindVertexArray(null);
    return vao;
  };

  const grainBuffer = gl.createBuffer();
  const grainArray = array(grainBuffer, [[4, 0], [4, 4], [1, 8]], 9, 1);
  const puffBuffer = gl.createBuffer();
  const puffArray = array(puffBuffer, [[4, 0], [1, 4]], 5, 1);
  const meshArrays = meshes.map((vertices) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    return { vao: array(buffer, [[3, 0], [3, 3], [3, 6]], 9, 0), count: vertices.length / 9 };
  });
  const empty = gl.createVertexArray();

  const shadowTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTexture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shadowTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTexture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const trackTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, trackTexture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 256, 256);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const surfaceTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, surfaceTexture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, surfaceSide, surfaceSide);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const drawSurface = (p) => {
    gl.uniform1i(p.at('heights'), 2);
    gl.bindVertexArray(empty);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, surfaceSide * 2, surfaceSide - 1);
  };

  const use = (p, uniforms) => {
    gl.useProgram(p);
    gl.uniform4fv(p.at('u'), uniforms.subarray(0, 84));
    if (p.at('shadowMap')) gl.uniform1i(p.at('shadowMap'), 0);
  };

  const drawMeshes = (p, draws, count, shadow) => {
    gl.uniform1f(p.at('shadowPass'), shadow);
    for (let i = 0; i < count; i++) {
      const d = draws.subarray(i * 16, i * 16 + 16);
      // The mesh is bound once per run of equal shapes.
      const mesh = meshArrays[d[0]];
      gl.uniform3fv(p.at('model'), d.subarray(1, 13));
      gl.uniform3fv(p.at('tint'), d.subarray(13, 16));
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  };

  return {
    gl,
    draw(frame) {
      const { uniforms, grains, grainCount, draws, drawCount, puffs, puffCount, tracks, surface, stage } = frame;
      gl.bindBuffer(gl.ARRAY_BUFFER, grainBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, grains.subarray(0, grainCount * 9), gl.STREAM_DRAW);
      if (stage !== 4) {
        gl.activeTexture(gl.TEXTURE2);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, surfaceSide, surfaceSide, gl.RED, gl.FLOAT, surface);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, puffBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, puffs.subarray(0, puffCount * 5), gl.STREAM_DRAW);
      if (tracks) {
        gl.activeTexture(gl.TEXTURE1);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RED, gl.UNSIGNED_BYTE, tracks);
      }

      // Shadow map.
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.BLEND);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      use(programs.grainShadow, uniforms);
      gl.uniform1f(programs.grainShadow.at('shadowPass'), 1);
      gl.bindVertexArray(grainArray);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, grainCount);
      use(programs.meshShadow, uniforms);
      drawMeshes(programs.meshShadow, draws, drawCount, 1);
      if (stage !== 4) {
        use(programs.sandShadow, uniforms);
        gl.uniform1f(programs.sandShadow.at('shadowPass'), 1);
        drawSurface(programs.sandShadow);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, shadowTexture);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.depthMask(false);
      gl.disable(gl.DEPTH_TEST);
      use(programs.sky, uniforms);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);

      if (stage !== 4) {
        use(programs.water, uniforms);
        gl.uniform1f(programs.water.at('sheet'), 0);
        gl.uniform3f(programs.water.at('corner'), -90, -1.15, -90);
        gl.uniform2f(programs.water.at('extent'), 180, 180);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.depthMask(true);

      use(programs.ground, uniforms);
      gl.uniform1i(programs.ground.at('tracks'), 1);
      const half = stage === 4 ? 14 : 9;
      gl.uniform3f(programs.ground.at('corner'), -half, 0, -half);
      gl.uniform2f(programs.ground.at('extent'), half * 2, half * 2);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      use(programs.mesh, uniforms);
      drawMeshes(programs.mesh, draws, drawCount, 0);

      if (stage !== 4) {
        use(programs.sand, uniforms);
        gl.uniform1f(programs.sand.at('shadowPass'), 0);
        drawSurface(programs.sand);
      }

      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      use(programs.grain, uniforms);
      gl.uniform1f(programs.grain.at('shadowPass'), 0);
      gl.bindVertexArray(grainArray);
      // Each grain of the physics is drawn with six small grains around it.
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 42, grainCount);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      if (stage !== 4) {
        use(programs.water, uniforms);
        gl.uniform1f(programs.water.at('sheet'), 1);
        gl.uniform3f(programs.water.at('corner'), -9, 0.06, -9);
        gl.uniform2f(programs.water.at('extent'), 18, Math.max(0, Math.min(18, uniforms[40] + 9.6)));
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      use(programs.puff, uniforms);
      gl.bindVertexArray(puffArray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, puffCount);
      gl.depthMask(true);
      gl.bindVertexArray(null);
    },
  };
}
