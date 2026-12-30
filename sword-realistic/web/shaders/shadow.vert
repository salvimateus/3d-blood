//#include common
layout(location = 0) in vec3 a_position;
void main() {
  gl_Position = light_projection() * vec4(lean(a_position), 1.0);
}
