// WebGL2 draw calls only: light map, table, jellies with refraction, overlays and tone map.
/* global SHADERS */

// eslint-disable-next-line no-unused-vars

// eslint-disable-next-line no-unused-vars
function createRenderer(gl) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float render targets are not available');
  const include = (text) => text.replace(/\/\/#include (\w+)/g, (_, part) => include(SHADERS[`${part}.glsl`]));
  const source = (name) => include(SHADERS[name]);
  const compile = (type, name) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source(name)}`);
    gl.compileShader(shader);
    return shader;
  };
  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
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
    background: program('screen.vert', 'background.frag'),
    solid: program('solid.vert', 'solid.frag'),
    jelly: program('jelly.vert', 'jelly.frag'),
    thickness: program('jelly.vert', 'thickness.frag'),
    light: program('light.vert', 'light.frag'),
    blockLight: program('block_light.vert', 'light.frag'),
    mesh: program('mesh.vert', 'mesh.frag'),
    final: program('screen.vert', 'final.frag'),
  };

  const empty = gl.createVertexArray();
  const skinBuffer = gl.createBuffer();
  const restBuffer = gl.createBuffer();
  const indexBuffer = gl.createBuffer();
  const simBuffer = gl.createBuffer();
  const edgeBuffer = gl.createBuffer();
  const dotBuffer = gl.createBuffer();

  const jellyArray = gl.createVertexArray();
  gl.bindVertexArray(jellyArray);
  const attribute = (buffer, location, size, stride, offset) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
  };
  attribute(skinBuffer, 0, 3, 6, 0);
  attribute(skinBuffer, 1, 3, 6, 3);
  attribute(restBuffer, 2, 4, 4, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  const meshArray = gl.createVertexArray();
  gl.bindVertexArray(meshArray);
  attribute(simBuffer, 0, 3, 3, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, edgeBuffer);
  const dotArray = gl.createVertexArray();
  gl.bindVertexArray(dotArray);
  attribute(dotBuffer, 0, 3, 3, 0);
  gl.bindVertexArray(null);

  const texture = (width, height, format, filter = gl.LINEAR) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const target = (width, height, format) => {
    const color = texture(width, height, format);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    return { frame, color, width, height };
  };
  const shadow = target(LIGHT_MAP_SIZE, LIGHT_MAP_SIZE, gl.RGBA8);
  const caustic = target(LIGHT_MAP_SIZE, LIGHT_MAP_SIZE, gl.RGBA8);

  let targets = null;
  function resize(width, height) {
    if (targets) {
      for (const t of [targets.scene, targets.thickness]) {
        gl.deleteTexture(t.color);
        gl.deleteFramebuffer(t.frame);
      }
      targets.renderbuffers.forEach((r) => gl.deleteRenderbuffer(r));
      gl.deleteFramebuffer(targets.multisample);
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
    targets = { width, height, multisample, renderbuffers, scene: target(width, height, gl.RGBA16F), thickness: target(width, height, gl.RGBA16F) };
  }

  let statics = null;
  function setStatics(data) {
    statics = data;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, restBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.attributes, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, skinBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.skin * 24, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, simBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.sim * 12, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(jellyArray);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(meshArray);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.edges, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  const into = (frame, width, height) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, width, height);
  };
  const bind = (location, unit, t) => {
    if (!location) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(location, unit);
  };
  function use(pass, view) {
    gl.useProgram(pass.p);
    const u = pass.u;
    if (u.u_viewProj) gl.uniformMatrix4fv(u.u_viewProj, false, view.camera.subarray(0, 16));
    if (u.u_eye) gl.uniform3fv(u.u_eye, view.camera.subarray(16, 19));
    if (u.u_forward) gl.uniform3fv(u.u_forward, view.camera.subarray(20, 23));
    if (u.u_right) gl.uniform3fv(u.u_right, view.camera.subarray(24, 27));
    if (u.u_up) gl.uniform3fv(u.u_up, view.camera.subarray(28, 31));
    if (u.u_tan) gl.uniform2fv(u.u_tan, view.camera.subarray(32, 34));
    if (u.u_time) gl.uniform1f(u.u_time, view.time);
    return u;
  }
  // Units 0 and 1 hold the light maps for every shader that draws the table.
  function useTable(pass, view) {
    const u = use(pass, view);
    bind(u.u_shadow, 0, shadow.color);
    bind(u.u_caustic, 1, caustic.color);
    if (u.u_bodies) gl.uniform4fv(u.u_bodies, view.bodies);
    if (u.u_bodyCount) gl.uniform1i(u.u_bodyCount, view.count);
    return u;
  }

  function lightMaps(view) {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    for (const [map, focus] of [[shadow, 0], [caustic, 1]]) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      into(map.frame, LIGHT_MAP_SIZE, LIGHT_MAP_SIZE);
      gl.clearColor(focus ? 0 : 1, focus ? 0 : 1, focus ? 0 : 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (focus) gl.blendFunc(gl.ONE, gl.ONE);
      else gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      const u = use(programs.light, view);
      gl.uniform1i(u.u_focus, focus);
      gl.bindVertexArray(jellyArray);
      for (let b = 0; b < view.count; b++) {
        gl.uniform3fv(u.u_tint, TINTS[statics.ranges[b * 4]]);
        gl.drawElements(gl.TRIANGLES, statics.ranges[b * 4 + 2], gl.UNSIGNED_INT, statics.ranges[b * 4 + 1] * 4);
      }
      if (view.block && !focus) {
        const s = use(programs.blockLight, view);
        gl.uniform1i(s.u_focus, 0);
        gl.uniform3f(s.u_tint, 0.12, 0.12, 0.14);
        gl.uniformMatrix4fv(s.u_model, false, view.block);
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
      }
    }
    gl.disable(gl.BLEND);
  }

  const resolve = () => {
    const { width, height, multisample, scene } = targets;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multisample);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.frame);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  };

  function draw(view) {
    const { width, height, multisample, scene, thickness } = targets;
    gl.bindBuffer(gl.ARRAY_BUFFER, skinBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, view.skin);
    lightMaps(view);

    into(multisample, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    useTable(programs.background, view);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const solid = useTable(programs.solid, view);
    gl.uniform1i(solid.u_kind, 1);
    for (const disc of view.discs) {
      if (disc[2] <= 0) continue;
      gl.uniform4fv(solid.u_disc, disc);
      gl.drawArrays(gl.TRIANGLES, 0, 64 * 5 * 6);
    }
    if (view.block) {
      gl.uniform1i(solid.u_kind, 0);
      gl.uniformMatrix4fv(solid.u_model, false, view.block);
      gl.uniform3fv(solid.u_half, BLOCK_HALF);
      gl.drawArrays(gl.TRIANGLES, 0, 8 * 8 * 6 * 6);
    }

    for (const b of view.order) {
      const count = statics.ranges[b * 4 + 2];
      const offset = statics.ranges[b * 4 + 1] * 4;
      const shape = statics.ranges[b * 4];
      resolve();

      into(thickness.frame, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const t = use(programs.thickness, view);
      bind(t.u_scene, 0, scene.color);
      gl.bindVertexArray(jellyArray);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, offset);
      gl.disable(gl.BLEND);

      into(multisample, width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      const u = use(programs.jelly, view);
      bind(u.u_scene, 0, scene.color);
      bind(u.u_thickness, 1, thickness.color);
      gl.uniform3fv(u.u_tint, TINTS[shape]);
      gl.uniform1f(u.u_shape, shape);
      gl.uniform4fv(u.u_impacts, view.impacts);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, offset);
    }

    if (view.showMesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, simBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, view.sim);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const u = use(programs.mesh, view);
      gl.uniform4f(u.u_color, 0.02, 0.02, 0.05, 0.42);
      gl.bindVertexArray(meshArray);
      gl.drawElements(gl.LINES, statics.edges.length, gl.UNSIGNED_INT, 0);
      if (view.dots.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, view.dots, gl.DYNAMIC_DRAW);
        gl.uniform4f(u.u_color, 0.1, 3.0, 2.2, 1);
        gl.bindVertexArray(dotArray);
        gl.drawArrays(gl.POINTS, 0, view.dots.length / 3);
      }
      gl.disable(gl.BLEND);
    }

    resolve();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(view.x, 0, width, height);
    gl.useProgram(programs.final.p);
    bind(programs.final.u.u_scene, 0, scene.color);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { resize, setStatics, draw, size: () => targets && [targets.width, targets.height] };
}
