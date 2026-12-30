//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_tone;
out vec3 v_position;
out vec3 v_normal;
out vec3 v_tone;

void main() {
  v_position = a_position;
  v_normal = a_normal;
  v_tone = a_tone;
  gl_Position = u_viewProj * vec4(a_position, 1.0);
}
