//#include common
layout(location = 0) in vec3 a_position;
void main() {
  gl_Position = u_viewProj * vec4(a_position, 1.0);
  gl_PointSize = 6.0;
}
