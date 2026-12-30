//#include common
//#include shadowing
//#include coatlight
in vec3 v_world;
in vec3 v_rest;
in vec3 v_normal;
in vec3 v_comb;
in vec4 v_color;
in float v_len;
in float v_h;
in float v_ao;
flat in int v_material;
flat in int v_coarse;
out vec4 color;

// Coverage of one layer of strands: each cell of a jittered grid grows one tapered hair.
float strands(vec3 q, vec3 n, float h, float aa, float thick, out float seed) {
  vec3 cell = floor(q - 0.5);
  float cover = 0.0;
  seed = 0.5;
  for (int i = 0; i < 8; i++) {
    vec3 c = cell + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    vec3 r = hash33(c);
    vec3 d = q - c - 0.15 - r * 0.7;
    float off = dot(d, n);
    if (abs(off) > 0.78) continue;
    float reach = 0.55 + 0.45 * fract(r.x * 7.13 + r.z * 3.7);
    if (h > reach) continue;
    float radius = thick * (1.0 - 0.70 * h / reach);
    float a = smoothstep(radius + aa, radius - aa, length(d - n * off));
    if (a > cover) {
      cover = a;
      seed = r.y;
    }
  }
  return cover;
}

// Noise stretched along the coat: long along the hair, fine across it.
float coat_streak() {
  vec3 along = normalize(v_comb + vec3(1e-4));
  vec3 q = v_rest - along * dot(v_rest, along) * 0.82;
  float s = noise(q * 175.0) * 0.65 + noise(q * 390.0 + 17.0) * 0.35;
  return clamp((s - 0.5) * 1.7 + 0.5, 0.0, 1.0);
}

// The ball of the eye. The lids are part of the head: they are drawn here only as they close.
vec3 eye_color(vec3 n, vec3 view) {
  // x points to the outer corner on both sides.
  vec3 local = v_comb;
  float blink = u[9].x;
  float slant = local.y - 0.07 * local.x;
  // The iris rides a little high, so that the upper lid rests over it.
  vec2 iris_at = local.xy - u[10].xy * 0.5 - vec2(0.0, 0.07);
  float r = length(iris_at);
  float fibres = noise(vec3(atan(iris_at.y, iris_at.x) * 11.0, r * 9.0, 3.0));
  // A dark brown iris that fills what shows, warmer around a large pupil.
  // A warm brown ring around the pupil, with a darker edge.
  vec3 iris = mix(vec3(0.095, 0.037, 0.009), vec3(0.042, 0.016, 0.005), smoothstep(0.42, 0.70, r)) * (0.75 + 0.50 * fibres);
  // Around the iris nothing light ever shows.
  vec3 ball = mix(iris, vec3(0.012, 0.008, 0.006), smoothstep(0.72, 0.82, r));
  ball = mix(ball, vec3(0.0012), smoothstep(0.35, 0.29, r));
  float wrap = clamp(dot(n, KEY) * 0.5 + 0.5, 0.0, 1.0);
  ball *= KEY_COLOR * wrap * 0.6 + ambient_light(n) * 0.9;
  // Light that entered through the cornea glows in the lower half of the iris, also in shade.
  ball += iris * smoothstep(0.08, -0.36, local.y) * smoothstep(0.30, 0.42, r) * smoothstep(0.80, 0.60, r) * 1.3 + iris * 0.20;
  // The upper lid shades the top of the eye.
  ball *= mix(1.0, 0.40, smoothstep(0.26, 0.56, slant));
  vec3 mirrored = reflect(-view, n);
  ball += environment(mirrored) * 0.030;
  // One clear highlight, high on the side of the light.
  float side = v_color.x;
  vec2 spot = vec2(clamp(dot(KEY, normalize(cross(vec3(0.0, 1.0, 0.0), view))), -0.6, 0.6) * side * 0.30, 0.25);
  ball += vec3(2.4) * smoothstep(0.095, 0.050, length(local.xy - spot + vec2(0.0, 0.05))) * step(0.0, local.z);
  // Blink: the lid comes down.
  float edge = mix(0.62, -0.62, blink);
  vec3 lid = vec3(0.012, 0.008, 0.006) * (KEY_COLOR * wrap + ambient_light(n));
  lid *= 1.0 - 0.6 * smoothstep(0.05, 0.0, abs(slant - edge));
  return mix(ball, lid, smoothstep(edge - 0.03, edge + 0.03, slant));
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(EYE - v_world);
  int material = v_material;
  // Plain clay, to judge the shapes alone.
  if (u[13].w > 0.5) {
    if (v_h > 0.0) discard;
    float tone = material == 8 ? (length(v_comb.xy) < 0.34 ? 0.02 : 0.11) : material == 2 ? 0.08 : 0.22;
    color = vec4(to_screen(vec3(tone) * (ambient_light(n) * 0.9 + KEY_COLOR * max(dot(n, KEY), 0.0) * mix(0.3, 1.0, v_ao)) * mix(0.45, 1.0, v_ao)), 1.0);
    return;
  }
  if (v_h > 0.0) {
    if (material != 0 || v_len < 0.0022) discard;
    float spacing = v_coarse == 1 ? u[13].x : u[12].w;
    vec3 q = v_rest / spacing;
    // Tips gather in soft locks.
    vec3 lock = floor(q * 0.19);
    vec3 centre = (lock + 0.25 + 0.5 * hash33(lock)) / 0.19;
    q += (q - centre) * v_h * v_h * 0.34;
    float clump = hash13(lock);
    if (v_h > 0.74 + 0.26 * clump) discard;
    float aa = max(length(fwidth(v_rest)) / spacing * 0.42, 0.07);
    float seed;
    float alpha = strands(q, normalize(v_normal), v_h, aa, 0.70, seed);
    // A dense undercoat closes the gaps near the skin.
    if (v_h < 0.42) {
      float other;
      float under = strands(q * 1.8 + 7.3, n, v_h * 1.9, aa * 1.8, 0.80, other);
      if (under > alpha) {
        alpha = under;
        seed = other;
      }
    }
    if (alpha < 0.08) discard;
    vec3 albedo = hair_color(v_color.rgb, v_color.a, coat_streak(), seed) * (0.90 + 0.20 * clump);
    // Guard hairs end darker on the sable parts.
    albedo *= 1.0 - 0.30 * smoothstep(0.55, 1.0, v_h) * step(0.72, fract(seed * 29.3)) * (0.2 + v_color.a);
    float lit = sunlight(v_world + KEY * 0.012, 0.0025, 0.0022);
    color = vec4(to_screen(shade_coat(albedo, n, v_comb, view, v_h, v_ao, lit, seed)), alpha);
    return;
  }

  float lit = sunlight(v_world + n * 0.006, 0.002, 0.0022);
  float wrap = clamp((dot(n, KEY) + 0.15) / 1.15, 0.0, 1.0) * mix(0.2, 1.0, lit);
  vec3 light = KEY_COLOR * wrap + ambient_light(n) * 0.8;
  vec3 mirrored = reflect(-view, n);
  vec3 halfway = normalize(KEY + view);
  float fresnel = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 5.0);
  vec3 c;
  if (material == 0) {
    // The skin under the coat. Where no hair grows it is shaded as a surface.
    float fine = noise(v_rest * 260.0);
    vec3 albedo = hair_color(v_color.rgb, v_color.a, coat_streak(), fine) * (0.82 + 0.36 * fine);
    float bare = smoothstep(0.0032, 0.0015, v_len);
    c = shade_coat(albedo, n, v_comb, view, mix(0.12, 0.8, bare), v_ao, lit, fine);
  } else if (material == 8) {
    color = vec4(to_screen(eye_color(n, view)), 1.0);
    return;
  } else if (material == 2) {
    // Pebbled leather, wet: small raised grains and a broad soft highlight.
    float grain = noise(v_rest * 520.0);
    vec3 bumps = vec3(noise(v_rest * 520.0 + vec3(0.6, 0.0, 0.0)), noise(v_rest * 520.0 + vec3(0.0, 0.6, 0.0)), noise(v_rest * 520.0 + vec3(0.0, 0.0, 0.6))) - grain;
    vec3 rough = normalize(n - bumps * 0.75);
    c = vec3(0.010, 0.0085, 0.0085) * (0.7 + 0.7 * grain) * light * mix(0.10, 1.0, v_ao * v_ao);
    c += KEY_COLOR * pow(max(dot(rough, halfway), 0.0), 22.0) * 0.055 * lit * v_ao;
    c += KEY_COLOR * pow(max(dot(rough, halfway), 0.0), 110.0) * 0.13 * lit * v_ao;
    c += environment(reflect(-view, rough)) * (0.010 + 0.12 * fresnel) * v_ao * v_ao;
  } else if (material == 3) {
    float grain = noise(v_rest * 380.0);
    float groove = 1.0 - 0.45 * smoothstep(0.0035, 0.0, abs(v_rest.x)) * step(0.0, n.y);
    c = v_color.rgb * (0.85 + 0.3 * grain) * groove * (light * 0.9 + vec3(0.12, 0.02, 0.02));
    c *= mix(0.25, 1.0, smoothstep(0.74, 0.87, v_rest.z));
    c += KEY_COLOR * pow(max(dot(normalize(n + (grain - 0.5) * 0.3), halfway), 0.0), 50.0) * 0.16 * lit;
    c += environment(mirrored) * (0.02 + 0.2 * fresnel);
  } else if (material == 4) {
    c = v_color.rgb * light * 0.8 + environment(mirrored) * (0.03 + 0.3 * fresnel);
  } else if (material == 5) {
    c = v_color.rgb * light + KEY_COLOR * pow(max(dot(n, halfway), 0.0), 40.0) * 0.08 * lit + environment(mirrored) * fresnel * 0.15;
  } else if (material == 6) {
    float grain = noise(v_rest * 300.0) * 0.6 + noise(v_rest * 90.0) * 0.4;
    float lift = abs(v_comb.y);
    float thread = smoothstep(0.0016, 0.0008, abs(lift - 0.0142)) * step(fract(v_comb.x * 26.0), 0.6);
    vec3 albedo = mix(v_color.rgb * (0.65 + 0.7 * grain), vec3(0.34, 0.20, 0.09), thread);
    albedo *= 1.0 + 0.5 * smoothstep(0.017, 0.022, lift);
    c = albedo * light + KEY_COLOR * pow(max(dot(n, halfway), 0.0), 22.0) * 0.055 * lit + environment(mirrored) * (0.01 + 0.10 * fresnel);
  } else if (material == 7) {
    float brushed = noise(v_rest * vec3(900.0, 180.0, 900.0));
    c = v_color.rgb * (environment(mirrored) * (0.75 + 0.3 * brushed) + light * 0.12) + KEY_COLOR * pow(max(dot(n, halfway), 0.0), 90.0) * 0.6 * lit;
  } else {
    // The inside of the mouth.
    c = v_color.rgb * light * 0.55 + environment(mirrored) * 0.015;
  }
  color = vec4(to_screen(c), 1.0);
}
