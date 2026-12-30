//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 a_rest;
out vec3 v_position;
out vec3 v_normal;
out vec3 v_rest;

void main() {
  v_position = a_position;
  v_normal = a_normal;
  v_rest = a_rest.xyz;
  gl_Position = u_viewProj * vec4(a_position, 1.0);
}
