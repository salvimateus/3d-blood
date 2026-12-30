//#include common
//#include place

out vec3 v_world;
out vec3 v_local;
out vec3 v_normal;
out vec3 v_color;
out vec4 v_look;
out vec4 v_shadow;

void main() {
  vec3 world = place();
  vec3 n = u_moving > 0.5 ? mat3(SWORD) * normal : normal;
  v_world = world;
  v_local = position;
  v_normal = n;
  v_color = color;
  v_look = look;
  v_shadow = LIGHT * vec4(world + normalize(n) * 0.018, 1.0);
  gl_Position = VIEW_PROJECTION * vec4(world, 1.0);
}
