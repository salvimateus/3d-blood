//#include common
//#include shadowing
//#include coatlight
layout(location = 0) in vec4 a_root;
layout(location = 1) in vec4 a_normal;
layout(location = 2) in vec4 a_comb;
layout(location = 3) in vec4 a_color;
layout(location = 4) in vec4 a_skin;
out vec4 v_color;
out float v_side;

vec3 along(vec3 root, vec3 n, vec3 comb, vec3 stray, float len, float s) {
  float wind = sin(TIME * 1.7 + a_root.y * 9.0 + a_root.z * 6.0);
  float h = 0.25 + s * 0.98;
  return root + len * (n * h * 0.60 + comb * h * (0.45 + 0.50 * h) + (vec3(wind * 0.05, -0.17, 0.0) + u[16].xyz * 2.2) * h * h + stray * h * 0.45);
}

void main() {
  mat3x4 m = bone(a_skin.xyz);
  vec3 root = move_point(m, a_root.xyz);
  vec3 n = normalize(move_direction(m, a_normal.xyz));
  vec3 comb = move_direction(m, a_comb.xyz);
  float seed = a_comb.w;
  vec3 stray = hash33(a_root.xyz * 517.0 + seed * 11.0) - 0.5;
  float len = a_root.w * (0.78 + 0.34 * fract(seed * 17.0));
  float s = float(gl_VertexID >> 1) / 4.0;
  vec3 p = along(root, n, comb, stray, len, s);
  vec3 ahead = along(root, n, comb, stray, len, s + 0.12);
  vec3 view = normalize(EYE - p);
  vec3 across = normalize(cross(ahead - p, view) + vec3(1e-5));
  bool fine = a_skin.w < 0.5;
  float width = (fine ? 0.00085 : 0.00125) * (1.0 - s * 0.8);
  v_side = float(gl_VertexID & 1) * 2.0 - 1.0;
  p += across * v_side * width;

  float edge = 1.0 - abs(dot(n, view));
  float alpha = smoothstep(0.42, 0.82, edge) * (1.0 - s * 0.45);
  vec3 albedo = hair_color(a_color.rgb, a_normal.w, seed, fract(seed * 13.7));
  vec3 lit = shade_coat(albedo, n, comb, view, 0.55 + 0.45 * s, a_color.w, sunlight(p, 0.003, 0.0015), seed);
  v_color = vec4(to_screen(lit), alpha);
  gl_Position = alpha < 0.05 ? vec4(2.0, 2.0, 2.0, 1.0) : VIEW_PROJECTION * vec4(p, 1.0);
}
