// Draws what Blood computed: the goo trail, the room and things, the thickness of the body, the body and the screen.
function createRenderer(canvas, shaders) {
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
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
  const programs = {
    room: program('room.vert', 'room.frag'),
    thing: program('thing.vert', 'thing.frag'),
    organ: program('thing.vert', 'organ.frag'),
    glass: program('thing.vert', 'glass.frag'),
    thickness: program('goo.vert', 'thickness.frag'),
    goo: program('goo.vert', 'goo.frag'),
    final: program('screen.vert', 'final.frag'),
    stamp: program('stamp.vert', 'stamp.frag'),
    dry: program('screen.vert', 'dry.frag'),
    dust: program('dust.vert', 'dust.frag'),
  };
  const attribute = (location, buffer, size, stride, offset, divisor = 0) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(location, divisor);
  };
  const buffer = (content, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, content, usage);
    return b;
  };
  const array = (setup) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    setup();
    gl.bindVertexArray(null);
    return vao;
  };
  const empty = gl.createVertexArray();

  let statics = null;
  let roomVao = null;
  const meshes = [];
  const gooBuffer = gl.createBuffer();
  const gooIndices = gl.createBuffer();
  const gooVao = array(() => {
    attribute(0, gooBuffer, 3, 36, 0);
    attribute(1, gooBuffer, 3, 36, 12);
    attribute(2, gooBuffer, 3, 36, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gooIndices);
  });
  let gooCount = 0;
  const stampBuffer = buffer(new Float32Array(200 * 7), gl.DYNAMIC_DRAW);
  const stampVao = array(() => {
    attribute(0, stampBuffer, 3, 28, 0);
    attribute(1, stampBuffer, 4, 28, 12);
  });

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
  const trail = texture(2048, 2048, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const trailTarget = target(trail);
  const clearTrail = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, trailTarget);
    gl.clearColor(0.3, 0.45, 0.1, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };
  clearTrail();

  let size = null;
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2_300_000 / Math.max(1, canvas.clientWidth * canvas.clientHeight)));
    const width = Math.max(2, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(2, Math.round(canvas.clientHeight * ratio));
    if (size && size.width === width && size.height === height) return;
    if (size) {
      for (const t of size.textures) gl.deleteTexture(t);
      for (const f of size.targets) gl.deleteFramebuffer(f);
      for (const r of size.buffers) gl.deleteRenderbuffer(r);
    }
    canvas.width = width;
    canvas.height = height;
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const msaa = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    const buffers = [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, slot]) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, r);
      return r;
    });
    const tw = Math.ceil(width / 2);
    const th = Math.ceil(height / 2);
    const opaque = texture(width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    const full = texture(width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    const thickness = texture(tw, th, gl.R16F, gl.RED, gl.HALF_FLOAT);
    const opaqueTarget = target(opaque);
    const fullTarget = target(full);
    const thicknessTarget = target(thickness);
    size = { width, height, tw, th, msaa, opaque, full, thickness, opaqueTarget, fullTarget, thicknessTarget, textures: [opaque, full, thickness], targets: [msaa, opaqueTarget, fullTarget, thicknessTarget], buffers };
  }

  const balls = new Float32Array(24 * 4);
  let ballCount = 0;
  let frame = null;
  function use(name) {
    const { p, u } = programs[name];
    gl.useProgram(p);
    if (u.u_viewProj) gl.uniformMatrix4fv(u.u_viewProj, false, frame.subarray(0, 16));
    if (u.u_eye) gl.uniform3fv(u.u_eye, frame.subarray(16, 19));
    if (u.u_time) gl.uniform1f(u.u_time, frame[19]);
    if (u.u_center) gl.uniform3fv(u.u_center, frame.subarray(20, 23));
    if (u.u_radius) gl.uniform1f(u.u_radius, frame[23]);
    if (u.u_tint) gl.uniform3fv(u.u_tint, frame.subarray(24, 27));
    if (u.u_glow) gl.uniform1f(u.u_glow, frame[27]);
    if (u.u_balls) gl.uniform4fv(u.u_balls, balls);
    if (u.u_ballCount) gl.uniform1i(u.u_ballCount, ballCount);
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

  let dried = 0;
  // Stamps are painted as they arrive, so that none is lost between two drawn frames.
  function paint(stamps, dt) {
    const count = stamps.length / 7;
    dried += dt;
    if (!count && dried < 2.5) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, trailTarget);
    gl.viewport(0, 0, 2048, 2048);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    if (dried >= 2.5) {
      dried = 0;
      gl.useProgram(programs.dry.p);
      gl.bindVertexArray(empty);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.ZERO, gl.ONE, gl.ZERO, gl.SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (count) {
      gl.useProgram(programs.stamp.p);
      gl.bindVertexArray(stampVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, stamps);
      gl.blendEquationSeparate(gl.FUNC_ADD, gl.MAX);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, count);
    }
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
  }

  function place(mesh, x, y, z, scale, qx, qy, qz, qw, inside) {
    const m = meshes[mesh];
    if (m.used >= 64) return;
    m.list.set([x, y, z, scale, qx, qy, qz, qw, inside, 0], m.used * 10);
    m.used++;
  }
  function drawMeshes(first, last) {
    for (let i = first; i < last; i++) {
      const m = meshes[i];
      if (!m.used) continue;
      gl.bindVertexArray(m.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.instances);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.list.subarray(0, m.used * 10));
      gl.drawArraysInstanced(gl.TRIANGLES, m.first, m.count, m.used);
    }
  }

  return {
    gl,
    clearTrail,
    paint,
    statics(data) {
      statics = data;
      const room = buffer(data.room);
      const uv = buffer(data.uv);
      roomVao = array(() => {
        attribute(0, room, 3, 40, 0);
        attribute(1, room, 3, 40, 12);
        attribute(2, room, 3, 40, 24);
        attribute(4, uv, 2, 8, 0);
      });
      const models = buffer(data.models);
      for (let i = 0; i < data.ranges.length / 2; i++) {
        const instances = buffer(new Float32Array(10 * 64), gl.DYNAMIC_DRAW);
        const vao = array(() => {
          attribute(0, models, 3, 40, 0);
          attribute(1, models, 3, 40, 12);
          attribute(2, models, 3, 40, 24);
          attribute(3, models, 1, 40, 36);
          attribute(5, instances, 4, 40, 0, 1);
          attribute(6, instances, 4, 40, 16, 1);
          attribute(7, instances, 2, 40, 32, 1);
        });
        meshes.push({ vao, instances, first: data.ranges[i * 2], count: data.ranges[i * 2 + 1], list: new Float32Array(10 * 64), used: 0 });
      }
    },
    mesh({ verts, indices }) {
      gl.bindVertexArray(gooVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gooBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(null);
      gooCount = indices.length;
    },
    draw(state) {
      if (!statics) return;
      resize();
      frame = state.frame;
      const ROUND = meshes.length - 2;
      for (const m of meshes) m.used = 0;
      const center = frame.subarray(20, 23);
      const near = [];
      for (let i = 0; i < frame[90]; i++) {
        const t = state.things.subarray(i * 12, i * 12 + 10);
        const kind = t[3];
        const where = t[8];
        place(kind, t[0], t[1], t[2], 1, t[4], t[5], t[6], t[7], where === 2 ? 1 : 0);
        if (where !== 2) near.push({ d: (t[0] - center[0]) ** 2 + (t[2] - center[2]) ** 2, x: t[0], y: t[1], z: t[2], r: t[9] * 0.72 });
      }
      near.sort((a, b) => a.d - b.d);
      balls.set(frame.subarray(48, 68), 0);
      ballCount = 5;
      for (const ball of near.slice(0, 19)) balls.set([ball.x, ball.y, ball.z, ball.r], ballCount++ * 4);
      // The dark organs, and the two eyes at the tips of the stalks.
      const organs = [];
      for (let i = 0; i < 3; i++) if (frame[79 + i * 4] > 0) organs.push(frame.subarray(76 + i * 4, 80 + i * 4));
      for (const o of organs) place(ROUND, o[0], o[1], o[2], o[3], 0, 0, 0, 1, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, size.msaa);
      gl.viewport(0, 0, size.width, size.height);
      gl.clearColor(0.012, 0.014, 0.03, 60);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      let u = use('room');
      bind(0, trail, u.u_goo);
      gl.uniform3fv(u.u_parts, [0, 0, 0, 0, -frame[40] * 6, 0, 0, -frame[95] * 1.3, 0, 0, 0, 0, 0, 0, frame[35] * -0.2]);
      gl.bindVertexArray(roomVao);
      gl.drawArrays(gl.TRIANGLES, 0, statics.roomVertices);
      use('thing');
      drawMeshes(0, ROUND);
      use('organ');
      drawMeshes(ROUND, ROUND + 1);
      resolve(size.opaqueTarget);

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
      gl.bindVertexArray(gooVao);
      gl.drawElements(gl.TRIANGLES, gooCount, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);

      gl.bindFramebuffer(gl.FRAMEBUFFER, size.msaa);
      gl.viewport(0, 0, size.width, size.height);
      gl.enable(gl.DEPTH_TEST);
      u = use('goo');
      bind(0, size.opaque, u.u_scene);
      bind(1, size.thickness, u.u_thickness);
      gl.uniform2f(u.u_size, size.width, size.height);
      gl.drawElements(gl.TRIANGLES, gooCount, gl.UNSIGNED_INT, 0);
      // The eyes sit on the goo, so they come after it.
      if (frame[74] > 0) {
        for (const m of meshes) m.used = 0;
        for (const at of [68, 71]) place(ROUND, frame[at], frame[at + 1], frame[at + 2], frame[74], 0, 0, 0, 1, 1);
        use('organ');
        drawMeshes(ROUND, ROUND + 1);
      }

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      use('glass');
      gl.bindVertexArray(roomVao);
      for (const [location, value] of [[5, [0, 0, 0, 1]], [6, [0, 0, 0, 1]]]) gl.vertexAttrib4f(location, ...value);
      gl.vertexAttrib2f(7, 0, 0);
      gl.drawArrays(gl.TRIANGLES, statics.roomVertices, statics.glassVertices);
      use('dust');
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.POINTS, 0, 260);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      resolve(size.fullTarget);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, size.width, size.height);
      gl.disable(gl.DEPTH_TEST);
      u = use('final');
      bind(0, size.full, u.u_scene);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
