//#include common
//#include skin

out vec3 v_position;
out vec3 v_normal;
out vec3 v_rest;
out vec3 v_color;
out vec4 v_light;
out float v_occlusion;
flat out int v_material;
// The axes of the head, for the eyes.
flat out mat3 v_head;
out vec4 v_head_light;

void main() {
  vec3 position, normal;
  skinned(position, normal);
  v_head = mat3(turn(g_turn, vec3(1.0, 0.0, 0.0)), turn(g_turn, vec3(0.0, 1.0, 0.0)), turn(g_turn, vec3(0.0, 0.0, 1.0)));
  v_position = position;
  v_normal = normal;
  v_rest = a_position;
  v_color = a_color;
  v_material = int(a_info.x + 0.5);
  v_occlusion = a_info.y;
  v_light = LIGHT * vec4(position + normal * 0.004, 1.0);
  v_head_light = HEAD_LIGHT * vec4(position, 1.0);
  gl_Position = VIEW * vec4(position, 1.0);
}
