//#include common
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 3) in vec4 a_fur;
layout(location = 4) in vec3 a_skin;
layout(location = 5) in vec2 a_extra;

void main() {
  int material = int(a_extra.x + 0.5);
  mat3x4 m = bone(a_skin);
  vec3 pos = a_pos;
  if (material == 3) pos += a_fur.yzw * (1.0 - u[9].y);
  vec3 p = move_point(m, pos);
  // The coat adds to the shape that casts the shadow.
  if (material <= 1) p += move_direction(m, a_normal * 0.35 + a_fur.yzw * 0.6) * a_fur.x;
  gl_Position = LIGHT_PROJECTION * vec4(p, 1.0);
}
