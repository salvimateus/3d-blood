#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_guides;
uniform mat4 u_viewProjection;
out vec3 v_color;

void main() {
  v_color = mix(vec3(0.15, 0.9, 1.0), vec3(1.0, 0.45, 0.2), float(gl_VertexID) / float(textureSize(u_guides, 0).x - 1));
  gl_Position = u_viewProjection * vec4(texelFetch(u_guides, ivec2(gl_VertexID, gl_InstanceID), 0).xyz, 1.0);
}
