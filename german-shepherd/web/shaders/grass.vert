//#include common
//#include shadowing
//#include meadow
layout(location = 0) in vec4 a_blade;
layout(location = 1) in vec3 a_more;
out vec3 v_color;

void main() {
  float s = float(gl_VertexID >> 1) / 2.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float height = a_blade.w;
  vec2 lean = vec2(cos(a_more.x), sin(a_more.x));
  float sway = sin(TIME * 1.4 + a_blade.x * 5.0 + a_blade.z * 4.0) * 0.14;
  vec3 root = a_blade.xyz;
  // Blades give way to the dog and spring back behind it.
  vec2 away = root.xz - u[15].xz;
  float near = (1.0 - smoothstep(0.18, 0.75, length(away))) * step(abs(root.y - u[15].y), 0.3);
  vec2 push = normalize(away + vec2(1e-4)) * near;
  vec3 p = root + vec3(lean.x, 0.0, lean.y) * height * (a_more.y + sway) * s * s + vec3(0.0, height * s * (1.0 - 0.28 * a_more.y * s) * (1.0 - 0.55 * near), 0.0);
  p.xz += push * height * s * 1.6;
  p.xz += vec2(-lean.y, lean.x) * side * 0.0095 * (1.0 - s * 0.92) * step(0.001, height);
  vec3 base = meadow(root.xz) * mix(0.75, 1.65, a_more.z);
  float shade = mix(0.6, 1.45, s);
  int kind = int(a_more.z + 0.5);
  if (a_more.z > 1.5) {
    vec3 face = normalize(vec3(VIEW_PROJECTION[0][0], VIEW_PROJECTION[1][0], VIEW_PROJECTION[2][0]));
    if (kind < 5) {
      // A small round head among the blades, turned to the viewer.
      vec3 rise = normalize(vec3(VIEW_PROJECTION[0][1], VIEW_PROJECTION[1][1], VIEW_PROJECTION[2][1]));
      int k = gl_VertexID;
      vec2 corner = k == 0 ? vec2(-1.0, 0.0) : k == 1 ? vec2(-0.5, 0.87) : k == 2 ? vec2(-0.5, -0.87) : k == 3 ? vec2(0.5, 0.87) : k == 4 ? vec2(0.5, -0.87) : vec2(1.0, 0.0);
      float wide = 0.019 * step(0.001, height);
      p = root + vec3(push.x * height + sway * 0.03, height * 0.85 * (1.0 - 0.5 * near), push.y * height) + (face * corner.x + rise * corner.y * 0.75) * wide;
      vec3 petal = kind == 2 ? vec3(0.80, 0.80, 0.74) : kind == 3 ? vec3(0.90, 0.60, 0.02) : vec3(0.38, 0.14, 0.62);
      base = petal * (1.0 + 0.25 * corner.y);
      shade = 1.0;
    } else {
      // A fallen leaf lies flat.
      int k = min(gl_VertexID, 3);
      vec2 corner = k == 0 ? vec2(-0.028, 0.0) : k == 1 ? vec2(0.0, -0.013) : k == 2 ? vec2(0.0, 0.013) : vec2(0.028, 0.0);
      float turn = a_more.x;
      p = root + vec3(mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * corner, 0.0).xzy + vec3(push.x * 0.05, 0.006 + near * 0.05 * abs(sin(TIME * 7.0 + turn)), push.y * 0.05);
      base = mix(vec3(0.42, 0.22, 0.02), vec3(0.55, 0.40, 0.04), a_more.y);
      shade = 1.0;
    }
  }
  float lit = sunlight(p + vec3(0.0, 0.006, 0.0), 0.001, 0.0008);
  vec3 light = KEY_COLOR * max(KEY.y, 0.0) * mix(0.3, 1.0, lit) + SKY_LIGHT;
  vec3 c = base * light * shade * mix(contact(root), 1.0, s * 0.45);
  v_color = to_screen(into_distance(c, p));
  gl_Position = VIEW_PROJECTION * vec4(p, 1.0);
}
