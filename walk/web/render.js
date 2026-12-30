// WebGL2 draw calls only: shadow map, sky, instanced shapes, skinned trunks, fur shells, water and lines.
/* global SHADERS */

const SHADOW_SIZE = 2048;
const M_TORSO = 4;
const M_HEAD = 9;
const M_GROUND = 14;
const MESHES = 15;
const SHELLS = 12;
const FUR = 3;
const HAIRY = 5;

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
    shape: program('mesh.vert', 'scene.frag'),
    trunk: program('mesh.vert', 'scene.frag', '#define TRUNK\n'),
    shapeShadow: program('mesh.vert', 'shadow.frag', '#define SHADOW\n'),
    trunkShadow: program('mesh.vert', 'shadow.frag', '#define SHADOW\n#define TRUNK\n'),
    water: program('water.vert', 'water.frag'),
    lines: program('line.vert', 'line.frag'),
    final: program('screen.vert', 'final.frag'),
  };

  const empty = gl.createVertexArray();
  const instanceBuffer = gl.createBuffer();
  const lineBuffer = gl.createBuffer();
  const vertexBuffer = gl.createBuffer();
  const indexBuffer = gl.createBuffer();
  const meshArray = gl.createVertexArray();
  let ranges = null;

  const attribute = (location, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };

  function setMeshes(vertices, indices, table) {
    ranges = table;
    gl.bindVertexArray(meshArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    attribute(0, 3, 10, 0);
    attribute(1, 3, 10, 3);
    attribute(2, 3, 10, 6);
    attribute(3, 1, 10, 9);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  const lineArray = gl.createVertexArray();
  gl.bindVertexArray(lineArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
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
      gl.deleteFramebuffer(targets.sceneFrame);
      gl.deleteFramebuffer(targets.multisample);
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
    const scene = texture(width, height, gl.RGBA16F, gl.LINEAR);
    const sceneFrame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene, 0);
    targets = { width, height, multisample, renderbuffers, scene, sceneFrame };
  }

  function use(pass, view) {
    gl.useProgram(pass.p);
    const u = pass.u;
    const c = view.camera;
    if (u.uView) gl.uniformMatrix4fv(u.uView, false, c.subarray(0, 16));
    if (u.uEye) gl.uniform4fv(u.uEye, c.subarray(16, 20));
    if (u.uRight) gl.uniform4fv(u.uRight, c.subarray(20, 24));
    if (u.uUp) gl.uniform4fv(u.uUp, c.subarray(24, 28));
    if (u.uForward) gl.uniform3fv(u.uForward, c.subarray(28, 31));
    if (u.uLight) gl.uniformMatrix4fv(u.uLight, false, c.subarray(32, 48));
    if (u.uShadow) gl.uniform1i(u.uShadow, 0);
    if (u.uGhost) gl.uniform1i(u.uGhost, view.ghost);
    return u;
  }

  // The instance attributes of one mesh begin at its place in the shared buffer.
  function instances(view, shadow) {
    const pass = shadow ? programs.shapeShadow : programs.shape;
    const u = use(pass, view);
    gl.bindVertexArray(meshArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    let offset = 0;
    const draws = [];
    for (let m = 0; m < MESHES; m++) {
      const count = view.counts[m];
      if (count) draws.push([m, offset, count]);
      offset += count;
    }
    for (const [m, at, count] of draws) {
      for (let k = 0; k < 5; k++) attribute(4 + k, k < 4 ? 3 : 4, 16, at * 16 + k * 3, 1);
      gl.uniform1i(u.uKind, m === M_GROUND ? 1 : 0);
      const [first, size] = [ranges[m * 2], ranges[m * 2 + 1]];
      gl.uniform1f(u.uShell, 0);
      gl.uniform1f(u.uFur, 0);
      gl.drawElementsInstanced(gl.TRIANGLES, size, gl.UNSIGNED_INT, first * 4, count);
    }
    if (shadow || view.ghost) return;
    // Fur and hair: shells that only the hairy instances keep.
    gl.disable(gl.CULL_FACE);
    gl.uniform1i(u.uKind, 0);
    for (const [m, at, count] of draws) {
      if (m !== 0 && m !== 1 && !(m >= M_HEAD && m < M_GROUND)) continue;
      for (let k = 0; k < 5; k++) attribute(4 + k, k < 4 ? 3 : 4, 16, at * 16 + k * 3, 1);
      for (let s = 1; s <= SHELLS; s++) {
        gl.uniform1f(u.uShell, s / SHELLS);
        gl.uniform1f(u.uFur, 1);
        gl.drawElementsInstanced(gl.TRIANGLES, ranges[m * 2 + 1], gl.UNSIGNED_INT, ranges[m * 2] * 4, count);
      }
    }
    gl.enable(gl.CULL_FACE);
  }

  function trunks(view, shadow) {
    const pass = shadow ? programs.trunkShadow : programs.trunk;
    const u = use(pass, view);
    gl.bindVertexArray(meshArray);
    // The trunk takes no instance data.
    for (let k = 4; k < 9; k++) gl.disableVertexAttribArray(k);
    gl.uniform1i(u.uKind, 2);
    for (let w = 0; w < view.counts[MESHES]; w++) {
      const t = view.trunks.subarray(w * 64, w * 64 + 64);
      const species = Math.round(t[0]);
      const m = M_TORSO + species;
      const [first, size] = [ranges[m * 2], ranges[m * 2 + 1]];
      gl.uniform3fv(u.uBones, t.subarray(4, 64));
      const furry = t[1] === FUR || t[1] === HAIRY;
      gl.uniform1f(u.uLook, t[1]);
      gl.uniform1f(u.uShell, 0);
      gl.uniform1f(u.uFur, 0);
      gl.drawElements(gl.TRIANGLES, size, gl.UNSIGNED_INT, first * 4);
      if (shadow || view.ghost || !furry) continue;
      gl.disable(gl.CULL_FACE);
      for (let s = 1; s <= SHELLS; s++) {
        gl.uniform1f(u.uShell, s / SHELLS);
        gl.uniform1f(u.uFur, t[2]);
        gl.drawElements(gl.TRIANGLES, size, gl.UNSIGNED_INT, first * 4);
      }
      gl.enable(gl.CULL_FACE);
    }
    for (let k = 4; k < 9; k++) gl.enableVertexAttribArray(k);
  }

  function draw(view) {
    const { width, height, multisample, scene, sceneFrame } = targets;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, view.instances, gl.STREAM_DRAW);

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
    gl.polygonOffset(2, 3);
    instances(view, true);
    trunks(view, true);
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
    view.ghost = view.inside ? 1 : 0;
    instances(view, false);
    trunks(view, false);
    if (view.inside) {
      // The bodies again as light that adds up, so that the bones show through them.
      view.ghost = 2;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      instances(view, false);
      trunks(view, false);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      view.ghost = 0;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    use(programs.water, view);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    const lines = view.counts[MESHES + 1];
    if (lines) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const u = use(programs.lines, view);
      gl.uniform4f(u.uSize, width, height, view.camera[27], 0);
      gl.bindVertexArray(lineArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, view.lines.subarray(0, lines * 12), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lines);
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multisample);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFrame);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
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

  return { setMeshes, resize, draw };
}
