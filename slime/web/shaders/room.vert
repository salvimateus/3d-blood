//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_info;
layout(location = 4) in vec2 a_uv;
uniform vec3 u_parts[5];
out vec3 v_position;
out vec3 v_local;
out vec3 v_normal;
out vec2 v_uv;
flat out int v_style;

void main() {
  int part = int(a_info.y + 0.5);
  vec3 p = a_position + (part == 3 && a_position.y < 0.1 ? vec3(0.0) : u_parts[part]);
  v_position = p;
  v_local = a_position;
  v_normal = a_normal;
  v_uv = a_uv;
  v_style = int(a_info.x + 0.5);
  gl_Position = u_viewProj * vec4(p, 1.0);
}
