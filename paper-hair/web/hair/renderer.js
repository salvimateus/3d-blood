// Draws the hair of any character: the guide curves in, procedural strands out. No strand
// geometry is stored; the vertex shader builds it from the guide and map textures.
//
// const hair = createHairRenderer(gl, SHADERS, { mapWidth, mapHeight, styles, points });
// hair.setGroom(roots, maps);        once per character (see src/hair/groom.blood)
// hair.setSkin(fields);              once per character: its distance fields, head then body
//                                    (see src/hair/field.blood); they keep strands out of the skin
// hair.setGuides(positions, count);  each frame: xyz1 per particle, world space
// hair.shadows(frame, look);         before the scene passes
// hair.draw(frame, look);            in the color pass, after the solid geometry
// hair.drawGuides(frame);
function createHairRenderer(gl, shaders, { mapWidth, mapHeight, styles, points, shadowSize = 1024 }) {
  const include = (source) => source.replace(/\/\/#include (\w+)/g, (_, name) => shaders[`${name}.glsl`]);
  const compile = (type, name) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, include(shaders[name]));
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(shader)}`);
    return shader;
  };
  const program = (vert, frag, captured) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
    if (captured) gl.transformFeedbackVaryings(p, captured, gl.SEPARATE_ATTRIBS);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${vert}+${frag}: ${gl.getProgramInfoLog(p)}`);
    const locations = new Map();
    p.at = (name) => {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name));
      return locations.get(name);
    };
    return p;
  };
  const texture = (internal, format, type, width, height, filter = gl.NEAREST) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const framebuffer = (color, depth) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    else gl.drawBuffers([gl.NONE]);
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    return f;
  };
  const depthTexture = (compare) => {
    const t = texture(gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, shadowSize, shadowSize);
    if (compare) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    return t;
  };

  const programs = {
    color: program('strand.vert', 'strand.frag'),
    front: program('strand.vert', 'depth.frag'),
    opacity: program('strand.vert', 'opacity.frag'),
    guides: program('guides.vert', 'guides.frag'),
    capture: program('strand.vert', 'depth.frag', ['v_center']),
  };
  const solidDepth = depthTexture(true);
  const front = depthTexture(false);
  const layers = texture(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, shadowSize, shadowSize, gl.LINEAR);
  const targets = { solid: framebuffer(null, solidDepth), front: framebuffer(null, front), layers: framebuffer(layers, null) };
  const empty = gl.createVertexArray();
  let rootTexture = null;
  let mapTexture = null;
  let guideTexture = null;
  let guideCount = 0;
  const volumes = [];
  const fieldScale = new Float32Array(6);
  const fieldBias = new Float32Array(6);

  const upload = (t, width, height, data) => {
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, data);
  };
  const bind = (unit, t) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };

  function setup(p, frame, look) {
    gl.useProgram(p);
    bind(0, guideTexture);
    bind(1, rootTexture);
    bind(2, mapTexture);
    gl.uniform1i(p.at('u_guides'), 0);
    gl.uniform1i(p.at('u_roots'), 1);
    gl.uniform1i(p.at('u_maps'), 2);
    gl.uniform2i(p.at('u_mapSize'), mapWidth, mapHeight);
    gl.uniform1i(p.at('u_points'), points);
    gl.uniformMatrix3fv(p.at('u_headRotation'), false, frame.rotation);
    gl.uniform3fv(p.at('u_headPosition'), frame.position);
    gl.uniform3fv(p.at('u_styles'), frame.styles);
    for (let i = 0; i < 2; i++) {
      gl.activeTexture(gl.TEXTURE8 + i);
      gl.bindTexture(gl.TEXTURE_3D, volumes[i]);
    }
    gl.uniform1i(p.at('u_headField'), 8);
    gl.uniform1i(p.at('u_bodyField'), 9);
    gl.uniform3fv(p.at('u_fieldScale'), fieldScale);
    gl.uniform3fv(p.at('u_fieldBias'), fieldBias);
    gl.uniform2fv(p.at('u_parting'), frame.parting);
    gl.uniform1f(p.at('u_wind'), frame.wind);
    gl.uniform1f(p.at('u_fill'), look.fill);
    gl.uniform1fv(p.at('u_look'), frame.look);
    gl.uniform1i(p.at('u_segments'), look.segments);
    gl.uniform1f(p.at('u_morph'), look.morph);
    gl.uniform1f(p.at('u_widthScale'), look.widthScale);
  }

  const strands = (look) => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (look.segments + 1) * 2, look.count);

  return {
    program,
    bindShadows(p, frame) {
      bind(3, solidDepth);
      bind(4, front);
      bind(5, layers);
      gl.uniform1i(p.at('u_solid'), 3);
      gl.uniform1i(p.at('u_front'), 4);
      gl.uniform1i(p.at('u_layers'), 5);
      gl.uniformMatrix4fv(p.at('u_light'), false, frame.light);
    },
    setGroom(roots, maps) {
      rootTexture = texture(gl.RGBA32F, gl.RGBA, gl.FLOAT, mapWidth * 2, mapHeight);
      upload(rootTexture, mapWidth * 2, mapHeight, roots);
      mapTexture = texture(gl.RGBA32F, gl.RGBA, gl.FLOAT, mapWidth * 2, mapHeight * styles);
      upload(mapTexture, mapWidth * 2, mapHeight * styles, maps);
    },
    // The buffer of field.blood: the count, then per field origin, cell, size, frame and values.
    setSkin(fields) {
      let at = 1;
      for (let i = 0; i < 2; i++) {
        const [x, y, z, cell, nx, ny, nz] = fields.subarray(at, at + 7);
        const low = [x, y, z];
        [nx, ny, nz].forEach((n, axis) => {
          fieldScale[i * 3 + axis] = 1 / (cell * n);
          fieldBias[i * 3 + axis] = (0.5 - low[axis] / cell) / n;
        });
        volumes[i] = gl.createTexture();
        gl.activeTexture(gl.TEXTURE8 + i);
        gl.bindTexture(gl.TEXTURE_3D, volumes[i]);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, nx, ny, nz, 0, gl.RED, gl.FLOAT, fields.subarray(at + 8, at + 8 + nx * ny * nz));
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        at += 8 + nx * ny * nz;
      }
    },
    setGuides(positions, count) {
      if (count !== guideCount) {
        guideTexture = texture(gl.RGBA32F, gl.RGBA, gl.FLOAT, points, count);
        guideCount = count;
      }
      upload(guideTexture, points, count, positions);
    },
    // `solids` draws the opaque geometry with the light matrix.
    shadows(frame, look, solids) {
      gl.viewport(0, 0, shadowSize, shadowSize);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.solid);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // The textures being written must not stay bound for reading.
      for (const unit of [3, 4, 5]) bind(unit, null);
      solids();

      // Fewer and wider strands are enough for the light.
      const count = Math.min(look.count, look.shadowCount);
      const lit = { ...look, count, segments: 16, morph: 0, widthScale: look.widthScale * Math.min(look.count / count, 4) };
      const pass = (p) => {
        setup(p, frame, lit);
        gl.uniformMatrix4fv(p.at('u_viewProjection'), false, frame.light);
        gl.uniform3fv(p.at('u_eye'), frame.key);
        gl.uniform1f(p.at('u_ortho'), 0.72 / shadowSize);
        gl.bindVertexArray(empty);
        strands(lit);
      };
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.front);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      pass(programs.front);

      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.layers);
      gl.disable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(programs.opacity);
      bind(4, front);
      gl.uniform1i(programs.opacity.at('u_front'), 4);
      gl.uniform1f(programs.opacity.at('u_weight'), 0.62);
      pass(programs.opacity);
      gl.disable(gl.BLEND);
    },
    draw(frame, look) {
      const p = programs.color;
      setup(p, frame, look);
      this.bindShadows(p, frame);
      gl.uniformMatrix4fv(p.at('u_viewProjection'), false, frame.viewProjection);
      gl.uniform3fv(p.at('u_eye'), frame.eye);
      gl.uniform1f(p.at('u_pixel'), frame.pixel);
      gl.uniform1f(p.at('u_ortho'), 0);
      gl.uniform3fv(p.at('u_key'), frame.key);
      gl.uniform3fv(p.at('u_color'), frame.color);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.colorMask(true, true, true, false);
      gl.bindVertexArray(empty);
      strands(look);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    },
    // The points of the first `count` render strands, as the vertex shader makes them: xyz of
    // both sides of each ribbon, so every point appears twice.
    capture(frame, look, count) {
      const p = programs.capture;
      const vertices = (look.segments + 1) * 2;
      setup(p, frame, look);
      gl.uniformMatrix4fv(p.at('u_viewProjection'), false, frame.viewProjection);
      gl.uniform3fv(p.at('u_eye'), frame.eye);
      gl.uniform1f(p.at('u_pixel'), frame.pixel);
      gl.uniform1f(p.at('u_ortho'), 0);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, buffer);
      gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, count * vertices * 12, gl.STREAM_READ);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffer);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindVertexArray(empty);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArraysInstanced(gl.POINTS, 0, vertices, count);
      gl.endTransformFeedback();
      gl.disable(gl.RASTERIZER_DISCARD);
      const points = new Float32Array(count * vertices * 3);
      gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, points);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.deleteBuffer(buffer);
      return { points, vertices };
    },
    drawGuides(frame) {
      const p = programs.guides;
      gl.useProgram(p);
      bind(0, guideTexture);
      gl.uniform1i(p.at('u_guides'), 0);
      gl.uniformMatrix4fv(p.at('u_viewProjection'), false, frame.viewProjection);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(empty);
      gl.drawArraysInstanced(gl.LINE_STRIP, 0, points, guideCount);
      gl.enable(gl.DEPTH_TEST);
    },
  };
}
