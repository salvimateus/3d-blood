//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_look;
out vec2 v_look;

void main() {
  v_look = a_look;
  gl_Position = VIEW_PROJECTION * vec4(a_position, 1.0);
}
