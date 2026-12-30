//#include common
//#include coat_color
in vec3 v_disc;
in vec3 v_view;
out vec4 color;

float disc(vec2 p, vec2 c, float r, float aa) {
  return smoothstep(r + aa, r - aa, length(p - c));
}

void main() {
  vec2 q = v_disc.xy;
  float side = v_disc.z;
  float r = length(q);
  float aa = max(fwidth(r), 0.004);
  vec3 view = normalize(v_view);
  vec3 n = normalize(vec3(q.x * 0.55 + side * 0.10, q.y * 0.50, 0.85));

  // The iris lies behind the cornea, so it shifts with the view as through a lens.
  vec2 look = u[9].xy * vec2(0.21, 0.17) + vec2(-side * u[10].x * 0.33, -u[10].x * 0.04);
  vec2 centre = look - view.xy * 0.055 + vec2(-side * 0.015, 0.0);
  vec2 p = q - centre;
  float d = length(p);
  float angle = atan(p.y, p.x);

  vec3 iris = mix(u[20].rgb, u[19].rgb, smoothstep(0.38, 0.82, d));
  float fibres = noise(vec3(angle * 17.0, d * 3.5, side)) * 0.65 + noise(vec3(angle * 46.0, d * 8.0, side * 3.0)) * 0.35;
  iris *= 0.60 + 0.85 * fibres;
  // Light gathers in the lower half of the iris.
  iris += u[20].rgb * smoothstep(0.15, -0.75, p.y) * smoothstep(0.90, 0.35, d) * 0.55;
  iris = mix(iris, u[20].rgb * 1.3, smoothstep(0.10, 0.0, abs(d - 0.52 * clamp(u[9].z, 0.3, 1.0) - 0.12)) * 0.25);
  float limbal = smoothstep(0.74, 0.92, d);
  iris = mix(iris, vec3(0.022, 0.018, 0.006), limbal * 0.93);

  float dilate = u[9].z;
  vec2 pupil = vec2(mix(0.19, 0.66, dilate), mix(0.64, 0.69, dilate));
  float within = smoothstep(1.0 + aa * 5.0 + 0.03, 1.0 - aa * 4.0, length(p / pupil));
  iris = mix(iris, vec3(0.006, 0.004, 0.006), within);
  vec3 sclera = vec3(0.13, 0.11, 0.035);
  vec3 eye = mix(sclera, iris, smoothstep(0.965, 0.93, d));
  // The upper lid casts a soft shadow.
  eye *= 0.95 - 0.55 * smoothstep(0.15, 1.05, q.y + abs(q.x) * 0.12) + 0.12 * smoothstep(0.0, -1.0, q.y);
  eye *= 1.0 - smoothstep(0.82, 1.0, r) * 0.55;
  vec3 lit = eye * 1.12;

  // Two catchlights and a soft sky reflection, fixed to the lens and not to the iris.
  vec2 g = q - u[9].xy * 0.045;
  float big = disc(g, vec2(-0.29, 0.34), 0.205, aa + 0.02);
  float little = disc(g, vec2(0.30, -0.28), 0.085, aa + 0.015);
  float tiny = disc(g, vec2(-0.08, 0.53), 0.042, aa + 0.012);
  lit += vec3(0.20, 0.26, 0.40) * smoothstep(0.55, 0.0, length((g - vec2(0.05, 0.50)) / vec2(1.3, 0.65))) * 0.30;
  lit = mix(lit, vec3(2.4, 2.35, 2.3), max(big, max(little * 0.85, tiny * 0.8)));
  lit += KEY_COLOR * pow(max(dot(n, normalize(KEY + view)), 0.0), 120.0) * 0.25;
  vec3 result = to_screen(lit);

  // Only the opening is drawn. Around it the coat itself is the lids.
  float shut = u[9].w;
  vec2 lid = lid_curves(q.x, side);
  float inside = min(min(lid.x - q.y, q.y - lid.y), (1.0 - r) * 1.3);
  // A thin soft lash line follows the whole opening, stronger under the upper lid.
  float upper = smoothstep(0.14, 0.0, lid.x - q.y);
  float line = smoothstep(0.085 + 0.045 * upper, 0.01, inside);
  result = mix(result, vec3(0.17, 0.075, 0.042), line * (0.62 + 0.28 * upper));
  float alpha = smoothstep(-aa * 2.5, aa * 2.0, inside) * (1.0 - smoothstep(0.93, 0.99, shut));
  if (alpha < 0.01) discard;
  color = vec4(result, alpha);
}
