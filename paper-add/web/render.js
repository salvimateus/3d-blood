// Draws the mesh that Blood made, with a shadow pass from the sun. No scene logic lives here.
const SHADOW_SIZE = 2048;
const OCCLUDER_RADIUS = [0.14, 0.17, 0.1, 0.06, 0.05, 0.04, 0.06, 0.05, 0.04, 0.09, 0.07, 0.09, 0.09, 0.07, 0.09];

function createRenderer(gl, vertices, indices) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const link = (vertex, fragment) => {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const location = (name) => gl.getUniformLocation(program, name);
    return { program, viewProj: location('viewProj'), lightViewProj: location('lightViewProj'), parts: location('parts'),
      eye: location('eye'), shadowMap: location('shadowMap'), occluders: location('occluders') };
  };
  const scene = link(SHADERS.sceneVert, SHADERS.sceneFrag);
  const caster = link(SHADERS.shadowVert, SHADERS.shadowFrag);

  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 2, 9]].forEach(([slot, size, offset]) => {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 44, offset * 4);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const depth = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shadowTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const occluders = new Float32Array(15 * 4);

  return {
    draw(uniforms, width, height) {
      const viewProj = uniforms.subarray(0, 16);
      const light = uniforms.subarray(16, 32);
      const eye = uniforms.subarray(32, 35);
      const parts = uniforms.subarray(36, 36 + 24 * 16);
      for (let b = 0; b < 15; b += 1) {
        const m = 36 + b * 16;
        occluders.set([uniforms[m + 12], uniforms[m + 13], uniforms[m + 14], OCCLUDER_RADIUS[b]], b * 4);
      }
      gl.bindVertexArray(array);
      gl.enable(gl.DEPTH_TEST);

      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(caster.program);
      gl.uniformMatrix4fv(caster.lightViewProj, false, light);
      gl.uniformMatrix4fv(caster.parts, false, parts);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.6, 0.62, 0.64, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(scene.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.uniform1i(scene.shadowMap, 0);
      gl.uniformMatrix4fv(scene.viewProj, false, viewProj);
      gl.uniformMatrix4fv(scene.lightViewProj, false, light);
      gl.uniformMatrix4fv(scene.parts, false, parts);
      gl.uniform3fv(scene.eye, eye);
      gl.uniform4fv(scene.occluders, occluders);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
    },
  };
}
