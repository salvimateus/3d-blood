//#include common
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in vec4 a_place;
layout(location = 4) in vec4 a_pose;
uniform float u_sway;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_color;
out vec3 v_local;
flat out vec2 v_what;

void main() {
  float c = cos(a_pose.x);
  float s = sin(a_pose.x);
  mat3 turn = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vec3 p = a_pos * a_pose.y;
  // Leaves stir in the wind and when the dog runs past.
  float near = 1.0 - smoothstep(0.4, 1.6, distance(a_place.xyz, u[15].xyz));
  p.xz += u_sway * a_pose.y * vec2(sin(TIME * 1.3 + a_place.x + a_pos.y * 3.0), cos(TIME * 1.1 + a_place.z)) * (0.025 + near * 0.09) * (a_pos.y + 0.8);
  v_world = a_place.xyz + turn * p;
  v_normal = turn * a_normal;
  v_color = a_color;
  v_local = a_pos;
  v_what = vec2(a_place.w, a_pose.z);
  gl_Position = VIEW_PROJECTION * vec4(v_world, 1.0);
}
