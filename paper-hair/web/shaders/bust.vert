#version 300 es
precision highp float;
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_data; // occlusion, weight of the head, scalp
uniform mat4 u_viewProjection;
uniform mat3 u_headRotation;
uniform vec3 u_headPosition;
out vec3 v_position;
out vec3 v_normal;
out vec3 v_rest;
out vec2 v_data;

void main() {
  float w = a_data.y;
  vec3 p = mix(a_position, u_headRotation * a_position + u_headPosition, w);
  v_position = p;
  v_normal = normalize(mix(a_normal, u_headRotation * a_normal, w));
  v_rest = a_position;
  v_data = a_data.xz;
  gl_Position = u_viewProjection * vec4(p, 1.0);
}
