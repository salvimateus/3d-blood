//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_disc;
out vec3 v_disc;
out vec3 v_view;

void main() {
  mat3 head = mat3(u[5].xyz, u[6].xyz, u[7].xyz);
  vec3 p = head * a_position + u[8].xyz;
  v_disc = a_disc;
  v_view = transpose(head) * normalize(EYE - p);
  // Drawn a hair nearer, so that the fur around never cuts a jagged edge into the eye.
  gl_Position = VIEW_PROJECTION * vec4(p + normalize(EYE - p) * 0.013, 1.0);
}
