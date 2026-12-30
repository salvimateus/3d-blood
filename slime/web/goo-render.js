// Draws the room, then the thickness of the goo, then the goo over the room.
function createGooRenderer(gl, canvas, shaders) {
  const source = (name) => `#version 300 es\nprecision highp float;\n${shaders[name].replace('//#include common', shaders['common.glsl'])}`;
  function program(vertex, fragment) {
    const p = gl.createProgram();
    for (const [type, name] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source(name));
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${vertex}+${fragment}: ${gl.getProgramInfoLog(p)}`);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  const programs = { glass: program('thing.vert', 'glass.frag'), room: program('room.vert', 'room.frag'), thickness: program('goo.vert', 'thickness.frag'), goo: program('goo.vert', 'goo.frag'), final: program('screen.vert', 'final.frag') };
  const attribute = (location, buffer, size, stride, offset) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
  };

  const roomVao = gl.createVertexArray();
  const roomBuffer = gl.createBuffer();
  const uvBuffer = gl.createBuffer();
  let roomCount = 0;
  let glassCount = 0;

  const gooVao = gl.createVertexArray();
  const gooBuffer = gl.createBuffer();
  const gooIndices = gl.createBuffer();
  gl.bindVertexArray(gooVao);
  attribute(0, gooBuffer, 3, 36, 0);
  attribute(1, gooBuffer, 3, 36, 12);
  attribute(2, gooBuffer, 3, 36, 24);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gooIndices);
  gl.bindVertexArray(null);
  const empty = gl.createVertexArray();

  function texture(width, height, internal, format, type) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const target = (t) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return f;
  };
  const blank = texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);

  let size = null;
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    const width = Math.max(2, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(2, Math.round(canvas.clientHeight * ratio));
    if (size && size.width === width && size.height === height) return;
    canvas.width = width;
    canvas.height = height;
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const msaa = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    for (const [format, slot] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, r);
    }
    const opaque = texture(width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    const full = texture(width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    const tw = Math.ceil(width / 2);
    const th = Math.ceil(height / 2);
    const thickness = texture(tw, th, gl.R16F, gl.RED, gl.HALF_FLOAT);
    size = { width, height, tw, th, msaa, opaque, full, thickness, opaqueTarget: target(opaque), fullTarget: target(full), thicknessTarget: target(thickness) };
  }

  const matrix = new Float32Array(16);
  function camera(at, yaw, pitch, distance) {
    const eye = [at[0] + Math.sin(yaw) * Math.cos(pitch) * distance, at[1] + Math.sin(pitch) * distance, at[2] + Math.cos(yaw) * Math.cos(pitch) * distance];
    eye[1] = Math.min(3.9, Math.max(0.15, eye[1]));
    const norm = (v) => v.map((x) => x / Math.hypot(...v));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const f = norm([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
    const r = norm(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    const aspect = canvas.width / canvas.height;
    const t = 0.37 * Math.max(1, Math.sqrt(1.3 / aspect));
    const sx = 1 / (t * aspect);
    const sy = 1 / t;
    const a = (90 + 0.05) / (0.05 - 90);
    const b = (2 * 90 * 0.05) / (0.05 - 90);
    matrix.set([r[0] * sx, u[0] * sy, -f[0] * a, f[0], r[1] * sx, u[1] * sy, -f[1] * a, f[1], r[2] * sx, u[2] * sy, -f[2] * a, f[2], -dot(r, eye) * sx, -dot(u, eye) * sy, dot(f, eye) * a + b, -dot(f, eye)]);
    return eye;
  }

  let eye;
  let shade;
  function use(name) {
    const { p, u } = programs[name];
    gl.useProgram(p);
    if (u.u_viewProj) gl.uniformMatrix4fv(u.u_viewProj, false, matrix);
    if (u.u_eye) gl.uniform3fv(u.u_eye, eye);
    if (u.u_time) gl.uniform1f(u.u_time, shade.time);
    if (u.u_center) gl.uniform3fv(u.u_center, shade.center);
    if (u.u_radius) gl.uniform1f(u.u_radius, 0.001);
    if (u.u_tint) gl.uniform3f(u.u_tint, 0.24, 0.42, 0.08);
    if (u.u_glow) gl.uniform1f(u.u_glow, 0);
    if (u.u_ballCount) gl.uniform1i(u.u_ballCount, 0);
    return u;
  }
  const bind = (unit, t, location) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(location, unit);
  };
  const resolve = (to) => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, size.msaa);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(0, 0, size.width, size.height, 0, 0, size.width, size.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  };

  return {
    room(data, uv, glass = 0) {
      glassCount = glass;
      gl.bindVertexArray(roomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, roomBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      attribute(0, roomBuffer, 3, 40, 0);
      attribute(1, roomBuffer, 3, 40, 12);
      attribute(2, roomBuffer, 3, 40, 24);
      attribute(4, uvBuffer, 2, 8, 0);
      roomCount = data.length / 10 - glass;
      gl.bindVertexArray(null);
    },
    draw(frame, at, yaw, pitch, distance, time) {
      resize();
      eye = camera(at, yaw, pitch, distance);
      shade = { time, center: [frame.info[2], frame.info[3], frame.info[4]] };
      gl.bindFramebuffer(gl.FRAMEBUFFER, size.msaa);
      gl.viewport(0, 0, size.width, size.height);
      gl.clearColor(0.02, 0.02, 0.05, 60);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      let u = use('room');
      bind(0, blank, u.u_goo);
      gl.uniform3fv(u.u_parts, new Float32Array(15));
      gl.bindVertexArray(roomVao);
      gl.drawArrays(gl.TRIANGLES, 0, roomCount);
      resolve(size.opaqueTarget);

      gl.bindVertexArray(gooVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gooBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, frame.verts, gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, frame.indices, gl.DYNAMIC_DRAW);

      gl.bindFramebuffer(gl.FRAMEBUFFER, size.thicknessTarget);
      gl.viewport(0, 0, size.tw, size.th);
      gl.disable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      u = use('thickness');
      bind(0, size.opaque, u.u_scene);
      gl.uniform2f(u.u_size, size.tw, size.th);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawElements(gl.TRIANGLES, frame.indices.length, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);

      gl.bindFramebuffer(gl.FRAMEBUFFER, size.msaa);
      gl.viewport(0, 0, size.width, size.height);
      gl.enable(gl.DEPTH_TEST);
      u = use('goo');
      bind(0, size.opaque, u.u_scene);
      bind(1, size.thickness, u.u_thickness);
      gl.uniform2f(u.u_size, size.width, size.height);
      gl.drawElements(gl.TRIANGLES, frame.indices.length, gl.UNSIGNED_INT, 0);
      if (glassCount) {
        use('glass');
        gl.bindVertexArray(roomVao);
        gl.vertexAttrib4f(5, 0, 0, 0, 1);
        gl.vertexAttrib4f(6, 0, 0, 0, 1);
        gl.vertexAttrib2f(7, 0, 0);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLES, roomCount, glassCount);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      resolve(size.fullTarget);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      u = use('final');
      bind(0, size.full, u.u_scene);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
