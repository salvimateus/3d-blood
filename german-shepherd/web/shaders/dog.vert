//#include common
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 a_color;
layout(location = 3) in vec4 a_fur;
layout(location = 4) in vec3 a_skin;
layout(location = 5) in vec2 a_extra;
uniform float u_shells;
out vec3 v_world;
out vec3 v_rest;
out vec3 v_normal;
out vec3 v_comb;
out vec4 v_color;
out float v_len;
out float v_h;
out float v_ao;
flat out int v_material;
flat out int v_coarse;

void main() {
  int material = int(a_extra.x + 0.5);
  mat3x4 m = bone(a_skin);
  vec3 pos = a_pos;
  float h = float(gl_InstanceID) / max(u_shells, 1.0);
  float len = a_fur.x;
  vec3 comb = a_fur.yzw;
  if (material == 3) {
    // The tongue folds back into the mouth and bobs while the dog pants.
    float pant = u[9].y;
    pos += a_fur.yzw * (1.0 - pant);
    pos.y += sin(TIME * 19.0) * 0.006 * pant * smoothstep(0.84, 0.92, a_pos.z);
    len = 0.0;
    comb = vec3(0.0);
  }
  if (material == 8) {
    len = 0.0;
    comb = a_fur.yzw;
  }
  vec3 n = normalize(move_direction(m, a_normal));
  vec3 p = move_point(m, pos);
  vec3 flow = material <= 1 ? move_direction(m, comb) : comb;
  if (material <= 1 && h > 0.0) {
    float wind = sin(TIME * 1.7 + a_pos.y * 9.0 + a_pos.z * 6.0);
    // The coat hangs, stirs and trails behind the movement.
    p += len * (n * h * 0.58 + flow * h * (0.45 + 0.50 * h) + (vec3(wind * 0.04, -0.16, 0.0) + u[16].xyz * 2.2) * h * h);
  }
  v_world = p;
  v_rest = a_pos;
  v_normal = n;
  v_comb = flow;
  v_color = a_color;
  v_len = len;
  v_h = h;
  v_ao = a_extra.y;
  v_material = material == 0 || material == 1 ? 0 : material;
  v_coarse = material == 1 ? 1 : 0;
  gl_Position = VIEW_PROJECTION * vec4(p, 1.0);
}
