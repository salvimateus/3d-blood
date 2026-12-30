// WebGL2 draw calls only: shadow map, sky, instances, glass, jellies with refraction, particles and tone map.
/* global SHADERS */

const SHADOW_SIZE = 2048;

// eslint-disable-next-line no-unused-vars
function createRenderer(gl) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float render targets are not available');
  const include = (text) => text.replace(/\/\/#include (\w+)/g, (_, part) => include(SHADERS[`${part}.glsl`]));
  const compile = (type, name, defines) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n${defines}${include(SHADERS[name])}`);
    gl.compileShader(shader);
    return shader;
  };
  const program = (vertex, fragment, defines = '') => {
    const p = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, vertex, defines), compile(gl.FRAGMENT_SHADER, fragment, defines)];
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${vertex}/${fragment}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
    }
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };
  const programs = {
    sky: program('screen.vert', 'sky.frag'),
    scene: program('scene.vert', 'scene.frag'),
    shadow: program('scene.vert', 'shadow.frag', '#define SHADOW\n'),
    jellyShadow: program('jelly.vert', 'shadow.frag', '#define SHADOW\n'),
    thickness: program('jelly.vert', 'thickness.frag'),
    jelly: program('jelly.vert', 'jelly.frag'),
    particle: program('particle.vert', 'particle.frag'),
    final: program('screen.vert', 'final.frag'),
  };

  const empty = gl.createVertexArray();
  const instanceBuffer = gl.createBuffer();
  const particleBuffer = gl.createBuffer();
  const jellyBuffer = gl.createBuffer();
  const jellyIndex = gl.createBuffer();
  let meshArrays = [];
  let jellyCount = 0;

  const attribute = (location, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };

  function setMeshes(meshes) {
    const vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, meshes.vertices, gl.STATIC_DRAW);
    const indices = gl.createBuffer();
    meshArrays = [0, 1, 2, 3, 4].map((m) => {
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      attribute(0, 3, 6, 0);
      attribute(1, 3, 6, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      if (m === 0) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, meshes.indices, gl.STATIC_DRAW);
      return { array, first: meshes.ranges[m * 2], count: meshes.ranges[m * 2 + 1] };
    });
    gl.bindVertexArray(null);
  }

  const jellyArray = gl.createVertexArray();
  gl.bindVertexArray(jellyArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, jellyBuffer);
  attribute(0, 3, 9, 0);
  attribute(1, 3, 9, 3);
  attribute(2, 3, 9, 6);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, jellyIndex);
  const particleArray = gl.createVertexArray();
  gl.bindVertexArray(particleArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
  attribute(0, 4, 12, 0, 1);
  attribute(1, 4, 12, 4, 1);
  attribute(2, 4, 12, 8, 1);
  gl.bindVertexArray(null);

  const texture = (width, height, format, filter) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };

  const shadowMap = texture(SHADOW_SIZE, SHADOW_SIZE, gl.DEPTH_COMPONENT24, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const shadowFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  gl.drawBuffers([gl.NONE]);

  let targets = null;
  function resize(width, height) {
    if (targets) {
      gl.deleteTexture(targets.scene);
      gl.deleteTexture(targets.thickness);
      for (const f of [targets.sceneFrame, targets.thicknessFrame, targets.multisample]) gl.deleteFramebuffer(f);
      targets.renderbuffers.forEach((r) => gl.deleteRenderbuffer(r));
    }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const multisample = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, multisample);
    const renderbuffers = [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, point]) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, r);
      return r;
    });
    const target = (w, h) => {
      const color = texture(w, h, gl.RGBA16F, gl.LINEAR);
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      return [color, frame];
    };
    const [scene, sceneFrame] = target(width, height);
    const [thickness, thicknessFrame] = target(width >> 1, height >> 1);
    targets = { width, height, multisample, renderbuffers, scene, sceneFrame, thickness, thicknessFrame };
  }

  function use(pass, view) {
    gl.useProgram(pass.p);
    const u = pass.u;
    const c = view.camera;
    if (u.uView) gl.uniformMatrix4fv(u.uView, false, c.subarray(0, 16));
    if (u.uEye) gl.uniform4fv(u.uEye, c.subarray(16, 20));
    if (u.uRight) gl.uniform4fv(u.uRight, c.subarray(20, 24));
    if (u.uUp) gl.uniform3fv(u.uUp, c.subarray(24, 27));
    if (u.uForward) gl.uniform3fv(u.uForward, c.subarray(28, 31));
    if (u.uLight) gl.uniformMatrix4fv(u.uLight, false, c.subarray(32, 48));
    if (u.uShadow) gl.uniform1i(u.uShadow, 0);
    return u;
  }

  // Every mesh has one instanced call, over its own part of the instance buffer.
  function instances(view, pass, u, glass) {
    gl.uniform1i(u.uPass, glass);
    let offset = 0;
    for (let m = 0; m < 5; m++) {
      const count = view.counts[m];
      if (count) {
        const mesh = meshArrays[m];
        gl.bindVertexArray(mesh.array);
        gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
        for (let k = 0; k < 4; k++) attribute(2 + k, 4, 16, offset * 16 + k * 4, 1);
        gl.uniform1i(u.uMesh, m);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, mesh.first * 4, count);
      }
      offset += count;
    }
  }

  const jelly = () => {
    gl.bindVertexArray(jellyArray);
    gl.drawElements(gl.TRIANGLES, jellyCount, gl.UNSIGNED_INT, 0);
  };

  function upload(view) {
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, view.instances, gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, view.particles, gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, jellyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, view.verts, gl.STREAM_DRAW);
    if (view.indices) {
      gl.bindVertexArray(jellyArray);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, view.indices, gl.STATIC_DRAW);
      jellyCount = view.indices.length;
      gl.bindVertexArray(null);
    }
  }

  function draw(view) {
    const { width, height, multisample, scene, sceneFrame, thickness, thicknessFrame } = targets;
    const resolve = () => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multisample);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFrame);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    };

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFrame);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 4);
    instances(view, programs.shadow, use(programs.shadow, view), 0);
    use(programs.jellyShadow, view);
    jelly();
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, multisample);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    use(programs.sky, view);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    instances(view, programs.scene, use(programs.scene, view), 0);
    resolve();

    if (jellyCount) {
      // Distance through the jelly: back faces add their distance, front faces take it away.
      gl.bindFramebuffer(gl.FRAMEBUFFER, thicknessFrame);
      gl.viewport(0, 0, width >> 1, height >> 1);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      use(programs.thickness, view);
      jelly();
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, multisample);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      const u = use(programs.jelly, view);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, scene);
      gl.uniform1i(u.uScene, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, thickness);
      gl.uniform1i(u.uThickness, 2);
      jelly();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
    }

    // Glass and particles blend over what is behind them.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    instances(view, programs.scene, use(programs.scene, view), 1);
    gl.disable(gl.CULL_FACE);
    use(programs.particle, view);
    gl.bindVertexArray(particleArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, view.particles.length / 12);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    resolve();
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(programs.final.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, scene);
    gl.uniform1i(programs.final.u.uScene, 1);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  return { setMeshes, resize, upload, draw, ready: () => meshArrays.length > 0 };
}
