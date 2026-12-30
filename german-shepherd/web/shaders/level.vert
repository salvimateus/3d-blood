//#include common
layout(location = 0) in vec3 a_sign;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_inset;
layout(location = 3) in vec4 a_box;
layout(location = 4) in vec4 a_half;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_local;
flat out vec3 v_half;
flat out int v_kind;

void main() {
  float bevel = 0.055;
  v_local = a_sign * a_half.xyz - a_sign * a_inset * bevel;
  v_world = a_box.xyz + v_local;
  v_normal = a_normal;
  v_half = a_half.xyz;
  v_kind = int(a_box.w + 0.5);
  gl_Position = VIEW_PROJECTION * vec4(v_world, 1.0);
}
