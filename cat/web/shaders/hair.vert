//#include common
//#include fur
//#include coat_color
//#include shading
layout(location = 0) in vec4 a_root;
layout(location = 1) in vec4 a_more;
out vec4 v_color;
out float v_side;

void main() {
  Vertex a = fetch(int(a_root.x));
  Vertex b = fetch(int(a_root.y));
  Vertex c = fetch(int(a_root.z));
  vec3 w = vec3(1.0 - a_root.w - a_more.x, a_root.w, a_more.x);
  Vertex v;
  v.p = a.p * w.x + b.p * w.y + c.p * w.z;
  v.len = a.len * w.x + b.len * w.y + c.len * w.z;
  v.n = normalize(a.n * w.x + b.n * w.y + c.n * w.z);
  v.ao = a.ao * w.x + b.ao * w.y + c.ao * w.z;
  v.comb = a.comb * w.x + b.comb * w.y + c.comb * w.z;
  vec4 look = vec4(a.look.xyz * w.x + b.look.xyz * w.y + c.look.xyz * w.z, a.look.w);
  float t = a.rest.w * w.x + b.rest.w * w.y + c.rest.w * w.z;

  float bare;
  vec3 albedo = coat_color(look, t, bare);
  int part = int(look.w + 0.5);
  if (part == 1 && look.z > 0.25 && (eye_distance(look.xyz) < 1.3 || (abs(look.x) < 0.11 && look.y < -0.12 && look.y > -0.27))) bare = 1.0;

  float s = float(gl_VertexID >> 1) / 3.0;
  v_side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float h = mix(0.35, 1.08 + a_more.y * 0.34, s);
  vec3 scatter = hash33(look.xyz * 531.0 + a_more.y) - 0.5;
  vec3 p = fur_point(v, h) + scatter * v.len * s * 0.55;
  vec3 ahead = fur_point(v, h + 0.1) + scatter * v.len * (s + 0.1) * 0.55;
  vec3 view = normalize(EYE - p);
  vec3 across = normalize(cross(ahead - p, view) + vec3(1e-5));
  p += across * v_side * 0.00185 * (1.0 - s * 0.85);

  float edge = 1.0 - abs(dot(v.n, view));
  float alpha = mix(0.13, 0.78, smoothstep(0.30, 0.85, edge)) * (1.0 - s * 0.55);
  if (bare > 0.3 || v.len < 0.01) alpha = 0.0;
  vec3 lit = shade_fur(albedo * (0.9 + 0.3 * a_more.z), v.n, v.comb, view, p, 0.55 + 0.45 * s, v.ao, part, a_more.z);
  v_color = vec4(to_screen(lit), alpha);
  gl_Position = alpha == 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : VIEW_PROJECTION * vec4(p, 1.0);
}
