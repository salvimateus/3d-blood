//#include common
//#include shadowing
//#include meadow
in vec3 v_world;
in vec3 v_normal;
in vec3 v_local;
flat in vec3 v_half;
flat in int v_kind;
out vec4 color;

vec3 wood(vec3 p, vec3 n) {
  float board = floor(p.z * 3.0);
  float grain = noise(vec3(p.x * 3.0, p.y * 26.0, p.z * 26.0 + board * 7.0));
  vec3 c = mix(vec3(0.20, 0.095, 0.030), vec3(0.42, 0.23, 0.085), grain * 0.7 + 0.3 * hash13(vec3(board)));
  float seam = smoothstep(0.035, 0.0, abs(fract(p.z * 3.0) - 0.5) - 0.465);
  return c * (1.0 - 0.6 * smoothstep(0.47, 0.5, abs(fract(p.z * 3.0) - 0.5))) * (1.0 - seam * 0.0);
}

vec3 stone(vec3 p, vec3 n) {
  vec2 at = abs(n.y) > 0.5 ? p.xz : abs(n.x) > 0.5 ? p.zy : p.xy;
  vec2 cell = at * vec2(1.6, 2.6);
  cell.x += step(1.0, mod(cell.y, 2.0)) * 0.5;
  vec2 f = abs(fract(cell) - 0.5);
  float mortar = max(smoothstep(0.455, 0.49, f.x), smoothstep(0.43, 0.48, f.y));
  float tone = hash13(vec3(floor(cell), 3.0));
  float grain = noise(p * 18.0) * 0.5 + noise(p * 55.0) * 0.5;
  vec3 c = mix(vec3(0.28, 0.25, 0.20), vec3(0.46, 0.40, 0.30), tone) * (0.75 + 0.5 * grain);
  return mix(c, vec3(0.14, 0.12, 0.09), mortar);
}

vec3 leaves(vec3 p) {
  float a = noise(p * 9.0);
  float b = noise(p * 23.0 + 4.0);
  return mix(vec3(0.020, 0.055, 0.008), vec3(0.17, 0.30, 0.040), smoothstep(0.30, 0.75, a * 0.5 + b * 0.5));
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 p = v_world;
  float top = v_half.y - v_local.y;
  float edge = min(v_half.x - abs(v_local.x), v_half.z - abs(v_local.z));
  float grain = noise(p * 30.0);
  vec3 albedo;
  if (v_kind == 0 || v_kind == 7) {
    // Turf on top, a lip of grass, and earth below.
    float hang = 0.09 + 0.09 * noise(p * vec3(14.0, 2.0, 14.0));
    vec3 earth = mix(vec3(0.085, 0.045, 0.020), vec3(0.19, 0.11, 0.05), noise(p * 5.0) * 0.6 + grain * 0.4);
    vec3 turf = meadow(p.xz) * (0.75 + 0.5 * noise(p * 45.0));
    albedo = mix(earth, turf, max(step(0.6, n.y), smoothstep(hang + 0.02, hang - 0.02, top)));
    if (v_kind == 7 && n.y > 0.6 && edge < 0.35) albedo = mix(vec3(0.55, 0.45, 0.20), vec3(0.45, 0.06, 0.04), step(0.5, fract((p.x + p.z) * 2.0)));
  } else if (v_kind == 1 || v_kind == 3 || v_kind == 4) {
    albedo = wood(p, n);
    if (v_kind == 3 && edge < 0.13 && n.y > 0.6) albedo = vec3(0.03, 0.22, 0.28) * (0.8 + 0.4 * grain);
    if (v_kind == 4) albedo *= mix(0.62, 1.0, step(0.13, abs(abs(v_local.x) - v_half.x * 0.6)));
  } else if (v_kind == 2) {
    albedo = stone(p, n);
  } else if (v_kind == 5) {
    float ring = step(0.5, fract(length(v_local.xz) * 3.2 - TIME * 0.8));
    albedo = mix(vec3(0.55, 0.035, 0.020), vec3(0.85, 0.42, 0.03), ring * step(0.6, n.y));
  } else {
    albedo = leaves(p);
    n = normalize(n + (vec3(noise(p * 11.0), noise(p * 11.0 + 7.0), noise(p * 11.0 + 13.0)) - 0.5) * 1.3);
  }
  // A pale rim on every edge that can be landed on.
  float rim = smoothstep(0.085, 0.045, edge) * smoothstep(0.075, 0.02, top);
  albedo = mix(albedo, albedo * 1.5 + vec3(0.16, 0.14, 0.08), rim * (v_kind == 6 ? 0.0 : 0.85));

  float lit = sunlight(p + n * 0.02, 0.0012, 0.0008);
  float wrap = max(dot(n, KEY), 0.0);
  vec3 light = KEY_COLOR * wrap * mix(0.12, 1.0, lit) + ambient_light(n) * mix(0.55, 1.0, smoothstep(0.0, 0.7, v_local.y + v_half.y));
  vec3 c = albedo * light * contact(p);
  color = vec4(to_screen(into_distance(c, p)), 1.0);
}
