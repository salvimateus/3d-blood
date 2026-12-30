// Uploads buffers and issues WebGL2 draw calls. The matrices and positions come from Blood.
function createRenderer(gl, models, box) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float targets');
  gl.getExtension('OES_texture_float_linear');

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const programs = {};
  for (const [name, [vertex, fragment]] of Object.entries(SHADERS)) {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(program)}`);
    const locations = new Map();
    programs[name] = {
      program,
      at(uniform) {
        if (!locations.has(uniform)) locations.set(uniform, gl.getUniformLocation(program, uniform));
        return locations.get(uniform);
      },
    };
  }

  function vertexArray(layout, stride, data, indices, usage = gl.STATIC_DRAW) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (data) gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    for (const [location, size, offset] of layout) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    }
    let elements = null;
    if (indices !== undefined) {
      elements = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
      if (indices) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, usage);
    }
    gl.bindVertexArray(null);
    return { vao, buffer, elements, count: indices ? indices.length : 0 };
  }

  const meshes = models.map((m) => vertexArray([[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]], 10, m.verts, m.indices));
  const water = vertexArray([[0, 3, 0], [1, 3, 3], [2, 1, 6], [3, 1, 7]], 8, null, null, gl.DYNAMIC_DRAW);
  const drops = vertexArray([[0, 3, 0], [1, 1, 3], [2, 3, 4], [3, 1, 7]], 8, null, undefined, gl.DYNAMIC_DRAW);
  const loose = vertexArray([[0, 3, 0], [1, 1, 3], [2, 3, 4], [3, 1, 7]], 8, null, undefined, gl.DYNAMIC_DRAW);
  const points = vertexArray([[0, 3, 0], [1, 3, 3]], 6, null, undefined, gl.DYNAMIC_DRAW);
  const empty = gl.createVertexArray();
  const stream = vertexArray([[0, 3, 0], [1, 3, 3], [2, 1, 6], [3, 1, 7]], 8, null, null, gl.DYNAMIC_DRAW);
  const counts = { water: 0, drops: 0, loose: 0, points: 0, stream: 0 };

  function upload(target, data) {
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, target.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  }

  function texture(width, height, internal, format, type, filter) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(width, height, hasColor, hasDepth, compare) {
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    const result = { framebuffer, width, height };
    if (hasColor) {
      result.color = texture(width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, result.color, 0);
    } else {
      gl.drawBuffers([gl.NONE]);
    }
    if (hasDepth) {
      result.depth = texture(width, height, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, compare ? gl.LINEAR : gl.NEAREST);
      if (compare) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, result.depth, 0);
    }
    return result;
  }
  const release = (t) => {
    if (!t) return;
    gl.deleteFramebuffer(t.framebuffer);
    gl.deleteTexture(t.color);
    gl.deleteTexture(t.depth);
  };

  const shadow = target(2048, 2048, false, true, true);
  const caustics = target(512, 320, true, false);
  let scene = null;
  let back = null;
  let final = null;
  function resize(width, height) {
    if (scene && scene.width === width && scene.height === height) return;
    [scene, back, final].forEach(release);
    scene = target(width, height, true, true);
    back = target(width, height, false, true);
    final = target(width, height, true, true);
  }

  const bind = (unit, tex, program, name) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(program.at(name), unit);
  };
  const use = (name) => {
    const p = programs[name];
    gl.useProgram(p.program);
    return p;
  };

  function drawItems(program, items) {
    for (const item of items) {
      const mesh = meshes[item.mesh];
      gl.uniformMatrix4fv(program.at('uModel'), false, item.matrix);
      gl.uniform3fv(program.at('uScale'), item.scale);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    }
  }
  const drawWater = () => {
    gl.bindVertexArray(water.vao);
    gl.drawElements(gl.TRIANGLES, counts.water, gl.UNSIGNED_INT, 0);
  };

  return {
    setSurface(mesh) {
      upload(water, mesh.verts);
      gl.bindVertexArray(water.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, water.elements);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
      counts.water = mesh.indexCount;
      upload(loose, mesh.drops);
      counts.loose = mesh.dropCount;
    },
    setOutside(mesh) {
      upload(stream, mesh.verts);
      gl.bindVertexArray(stream.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, stream.elements);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
      counts.stream = mesh.indexCount;
      counts.jet = mesh.jetIndices;
    },
    setState(state) {
      upload(drops, state.drops);
      counts.drops = state.drops.length / 8;
      upload(points, state.particles);
      counts.points = state.count;
    },
    resize,
    draw(frame) {
      const { view, items, tank, tankInverse, back: since, time, liquid, showParticles, width, height } = frame;
      resize(width, height);
      const viewProj = view.subarray(0, 16);
      const light = view.subarray(16, 32);
      const eye = view.subarray(48, 51);
      const sun = view.subarray(62, 65);
      // The sun in the tank frame, for the caustics on its floor.
      const localSun = [0, 1, 2].map((i) => tank[i * 4] * sun[0] + tank[i * 4 + 1] * sun[1] + tank[i * 4 + 2] * sun[2]);
      const pixels = height / (2 * view[61]);

      // Shadow of the tank and the toys.
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.framebuffer);
      gl.viewport(0, 0, shadow.width, shadow.height);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      let p = use('depth');
      gl.uniformMatrix4fv(p.at('uViewProj'), false, light);
      drawItems(p, items);

      gl.bindFramebuffer(gl.FRAMEBUFFER, caustics.framebuffer);
      gl.viewport(0, 0, caustics.width, caustics.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      if (!showParticles && counts.water) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        p = use('caustic');
        gl.uniform3fv(p.at('uBox'), box);
        gl.uniform3fv(p.at('uLocalSun'), localSun);
        drawWater();
        gl.disable(gl.BLEND);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      p = use('background');
      gl.uniform3fv(p.at('uSun'), sun);
      gl.uniform3fv(p.at('uEye'), eye);
      gl.uniform3fv(p.at('uRight'), view.subarray(51, 54));
      gl.uniform3fv(p.at('uUp'), view.subarray(54, 57));
      gl.uniform3fv(p.at('uForward'), view.subarray(57, 60));
      gl.uniform2fv(p.at('uTan'), view.subarray(60, 62));
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      p = use('mesh');
      gl.uniformMatrix4fv(p.at('uViewProj'), false, viewProj);
      gl.uniformMatrix4fv(p.at('uLight'), false, light);
      gl.uniformMatrix4fv(p.at('uTankInverse'), false, tankInverse);
      gl.uniform3fv(p.at('uSun'), sun);
      gl.uniform3fv(p.at('uEye'), eye);
      gl.uniform3fv(p.at('uBox'), box);
      gl.uniform1f(p.at('uTime'), time);
      bind(0, shadow.depth, p, 'uShadow');
      bind(1, caustics.color, p, 'uCaustics');
      drawItems(p, items);

      const sprites = (buffer, count, sinceStep, under) => {
        if (!count) return;
        const s = use('sprite');
        gl.uniformMatrix4fv(s.at('uViewProj'), false, viewProj);
        gl.uniformMatrix4fv(s.at('uTank'), false, tank);
        gl.uniform3fv(s.at('uBox'), box);
        gl.uniform1f(s.at('uPixels'), pixels);
        gl.uniform1f(s.at('uBack'), sinceStep);
        gl.uniform1i(s.at('uUnder'), under);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(buffer.vao);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      };
      // Bubbles go in before the water, which then refracts and tints them.
      if (!showParticles && liquid.foam > 0.5) sprites(drops, counts.drops, since, 1);

      // The far side of the water, for its thickness.
      gl.bindFramebuffer(gl.FRAMEBUFFER, back.framebuffer);
      gl.clearDepth(0);
      gl.depthFunc(gl.GREATER);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (!showParticles && counts.water) {
        p = use('waterBack');
        gl.uniformMatrix4fv(p.at('uViewProj'), false, viewProj);
        gl.uniformMatrix4fv(p.at('uTank'), false, tank);
        gl.uniform3fv(p.at('uBox'), box);
        drawWater();
      }
      gl.clearDepth(1);
      gl.depthFunc(gl.LESS);

      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, final.framebuffer);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, final.framebuffer);

      if (showParticles) {
        p = use('particles');
        gl.uniformMatrix4fv(p.at('uViewProj'), false, viewProj);
        gl.uniformMatrix4fv(p.at('uTank'), false, tank);
        gl.uniform3fv(p.at('uBox'), box);
        gl.uniform1f(p.at('uPixels'), pixels);
        gl.uniform1f(p.at('uBack'), since);
        gl.bindVertexArray(points.vao);
        gl.drawArrays(gl.POINTS, 0, counts.points);
      } else if (counts.water) {
        p = use('water');
        gl.uniformMatrix4fv(p.at('uViewProj'), false, viewProj);
        gl.uniformMatrix4fv(p.at('uTank'), false, tank);
        gl.uniformMatrix4fv(p.at('uLight'), false, light);
        gl.uniform3fv(p.at('uBox'), box);
        gl.uniform3fv(p.at('uSun'), sun);
        gl.uniform3fv(p.at('uEye'), eye);
        gl.uniform3fv(p.at('uForward'), view.subarray(57, 60));
        gl.uniform3fv(p.at('uAbsorb'), liquid.absorb);
        gl.uniform3fv(p.at('uScatter'), liquid.scatter);
        gl.uniform1f(p.at('uIor'), liquid.ior);
        gl.uniform1f(p.at('uCalm'), liquid.ripple);
        gl.uniform1f(p.at('uTime'), time);
        gl.uniform1f(p.at('uFoam'), liquid.foam);
        gl.uniform2f(p.at('uScreen'), width, height);
        bind(0, shadow.depth, p, 'uShadow');
        bind(1, scene.color, p, 'uScene');
        bind(2, scene.depth, p, 'uSceneDepth');
        bind(3, back.depth, p, 'uBackDepth');
        drawWater();
      }

      if (!showParticles && liquid.foam > 0.5) {
        sprites(drops, counts.drops, since, 0);
        sprites(loose, counts.loose, 0, 0);
      }

      if (counts.stream) {
        p = use('stream');
        gl.uniformMatrix4fv(p.at('uViewProj'), false, viewProj);
        gl.uniformMatrix4fv(p.at('uTank'), false, tank);
        gl.uniform3fv(p.at('uBox'), box);
        gl.uniform3fv(p.at('uSun'), sun);
        gl.uniform3fv(p.at('uEye'), eye);
        gl.uniform3fv(p.at('uAbsorb'), liquid.absorb);
        gl.uniform3fv(p.at('uScatter'), liquid.scatter);
        gl.uniform1f(p.at('uFoam'), liquid.foam);
        gl.uniform1f(p.at('uTime'), time);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(stream.vao);
        gl.drawElements(gl.TRIANGLES, counts.jet, gl.UNSIGNED_INT, 0);
        // The tub stands on its own bench and does not tilt with the tank.
        gl.uniformMatrix4fv(p.at('uTank'), false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        gl.drawElements(gl.TRIANGLES, counts.stream - counts.jet, gl.UNSIGNED_INT, counts.jet * 4);
        gl.disable(gl.BLEND);
      }

      p = use('glass');
      gl.uniformMatrix4fv(p.at('uViewProj'), false, viewProj);
      gl.uniformMatrix4fv(p.at('uTank'), false, tank);
      gl.uniform3fv(p.at('uBox'), box);
      gl.uniform3fv(p.at('uSun'), sun);
      gl.uniform3fv(p.at('uEye'), eye);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 24);
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
      p = use('post');
      bind(0, final.color, p, 'uImage');
      gl.uniform2f(p.at('uTexel'), 1 / width, 1 / height);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
    },
  };
}
