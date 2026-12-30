//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in float a_shine;
layout(location = 5) in vec4 i_place;
layout(location = 6) in vec4 i_turn;
layout(location = 7) in vec2 i_flags;
out vec3 v_position;
out vec3 v_normal;
out vec3 v_color;
out float v_shine;
out float v_inside;

vec3 turn(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  v_position = i_place.xyz + turn(i_turn, a_position * i_place.w);
  v_normal = turn(i_turn, a_normal);
  v_color = a_color;
  v_shine = a_shine;
  v_inside = i_flags.x;
  gl_Position = u_viewProj * vec4(v_position, 1.0);
}
