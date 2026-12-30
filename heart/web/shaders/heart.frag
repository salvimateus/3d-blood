//#include common
in vec3 v_world;
in vec3 v_rest;
in vec3 v_normal;
in vec4 v_look;
in vec4 v_vessel;
in float v_thickness;
uniform highp sampler2DShadow u_shadow;
out vec4 color;

// Relief of the tissue: muscle bundles that run obliquely, plus grain.
float relief(vec3 p, float flesh) {
  vec3 q = vec3(0.819 * p.x + 0.574 * p.y, -0.574 * p.x + 0.819 * p.y, p.z);
  q += 0.09 * vec3(noise(p * 3.1), noise(p * 3.1 + 7.0), noise(p * 3.1 + 13.0));
  float bundles = noise(q * vec3(30.0, 5.5, 30.0));
  float fine = noise(q * vec3(70.0, 17.0, 70.0));
  float grain = noise(p * 46.0);
  return flesh * (bundles * 0.62 + fine * 0.3) + grain * 0.28;
}

// Rounded lobules: the height of the nearest of a jittered lattice of small domes.
float lobules(vec3 p) {
  vec3 base = floor(p - 0.5);
  float nearest = 1.0;
  for (int i = 0; i < 8; i++) {
    vec3 cell = base + vec3(i & 1, (i >> 1) & 1, i >> 2);
    vec3 d = p - cell - 0.2 - 0.6 * vec3(hash(cell), hash(cell + 17.0), hash(cell + 31.0));
    nearest = min(nearest, dot(d, d));
  }
  return max(1.0 - nearest * 1.7, 0.0);
}

float shadow(vec3 p, vec3 n) {
  vec4 s = mat4(u[4], u[5], u[6], u[7]) * vec4(p + n * 0.025, 1.0);
  vec3 q = s.xyz / s.w * 0.5 + 0.5;
  float lit = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(u_shadow, 0));
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 12.0) * 5.0;
    lit += texture(u_shadow, vec3(q.xy + vec2(cos(a), sin(a)) * r * texel, q.z - 0.0022));
  }
  return lit / 12.0;
}

void main() {
  vec3 geometric = normalize(v_normal);
  vec3 view = normalize(u[8].xyz - v_world);
  float great = clamp(v_vessel.x + v_vessel.y + v_vessel.z, 0.0, 1.0);
  float flesh = 1.0 - great;
  float coronary = max(v_look.y, v_look.z);

  // Bump from the gradient of the tissue relief.
  float e = 0.006;
  float h0 = relief(v_rest, flesh);
  vec3 g = vec3(relief(v_rest + vec3(e, 0, 0), flesh), relief(v_rest + vec3(0, e, 0), flesh), relief(v_rest + vec3(0, 0, e), flesh)) - h0;
  g /= e;
  g -= geometric * dot(g, geometric);

  // Fat: a soft-edged mask with lobules that stand out from the muscle.
  float ragged = (noise(v_rest * 9.0) - 0.5) * 0.7 + (noise(v_rest * 24.0) - 0.5) * 0.3;
  float fat = smoothstep(0.24, 0.92, v_look.x + ragged) * smoothstep(0.06, 0.4, v_look.x) * flesh * flesh * (1.0 - smoothstep(0.02, 0.45, coronary));
  float lobe = 0.0;
  vec3 lobe_slope = vec3(0.0);
  if (fat > 0.001) {
    // The warp makes lobules of uneven size and shape.
    vec3 q = v_rest * 19.0 + 1.3 * vec3(noise(v_rest * 16.0), noise(v_rest * 16.0 + 5.0), noise(v_rest * 16.0 + 9.0));
    lobe = lobules(q);
    lobe_slope = vec3(lobules(q + vec3(0.16, 0, 0)), lobules(q + vec3(0, 0.16, 0)), lobules(q + vec3(0, 0, 0.16))) - lobe;
    lobe_slope = (lobe_slope - geometric * dot(lobe_slope, geometric)) / 0.16;
  }
  vec3 n = normalize(geometric - g * 0.0115 * (1.0 - coronary * 0.8) * (1.0 - fat * 0.75) - lobe_slope * fat * 0.2);

  float low = noise(v_rest * 3.4) * 0.65 + noise(v_rest * 8.0) * 0.35;
  vec3 albedo = mix(u[12].rgb, u[13].rgb, smoothstep(0.28, 0.75, low));
  albedo *= 0.62 + 0.72 * smoothstep(0.2, 0.85, h0 / 1.1);

  // Fine dark capillaries.
  float web = abs(noise(v_rest * 13.0 + 3.0 * noise(v_rest * 5.0)) - 0.5);
  float patches = smoothstep(0.45, 0.75, noise(v_rest * 7.0 + 21.0));
  albedo = mix(albedo, vec3(0.06, 0.004, 0.018), smoothstep(0.07, 0.0, web) * 0.45 * patches * flesh);

  // Great vessels: smoother walls with faint lengthwise streaks.
  float streak = noise(v_rest * vec3(26.0, 3.0, 26.0));
  float mottle = noise(v_rest * 9.0) * 0.6 + noise(v_rest * 23.0) * 0.4;
  float tone = 0.5 + (mottle - 0.5) * 0.3;
  vec3 aorta = mix(u[15].rgb, vec3(0.36, 0.13, 0.085), smoothstep(0.25, 0.75, mottle)) * (0.72 + 0.45 * streak);
  vec3 pulmonary = mix(u[16].rgb * 1.3, u[15].rgb * 0.6, tone) * (0.86 + 0.28 * streak);
  vec3 vein = mix(u[16].rgb, vec3(0.075, 0.015, 0.035), tone) * (0.84 + 0.32 * streak);
  vec3 wall = aorta * v_vessel.x + pulmonary * v_vessel.y + vein * v_vessel.z;
  // Small vessels feed the walls of the large ones.
  float twigs = abs(noise(v_rest * vec3(17.0, 9.0, 17.0) + 2.5 * noise(v_rest * 6.0)) - 0.5);
  wall = mix(wall, vec3(0.16, 0.006, 0.008), smoothstep(0.08, 0.0, twigs) * 0.2 * smoothstep(0.4, 0.75, mottle));
  albedo = albedo * flesh + wall;

  // Fat is translucent: the muscle shows through, most of all between the lobules.
  vec3 tallow = u[14].rgb * (0.9 + 0.12 * lobe) * (0.82 + 0.3 * noise(v_rest * 11.0));
  albedo = mix(albedo, tallow, fat * (0.46 + 0.22 * smoothstep(0.0, 0.7, lobe)));

  albedo = mix(albedo, u[15].rgb * (0.85 + 0.3 * streak), smoothstep(0.1, 0.75, v_look.y));
  albedo = mix(albedo, u[16].rgb * 1.25, smoothstep(0.1, 0.75, v_look.z));
  float lumen = v_vessel.w;
  albedo = mix(albedo, vec3(0.03, 0.002, 0.003), lumen);

  float ao = v_look.w;
  float deep = mix(1.0, ao, 0.85) * (1.0 - lumen * 0.75);
  vec3 key = u[11].xyz;
  vec3 right = u[23].xyz, up = u[24].xyz, forward = u[25].xyz;
  float lit = shadow(v_world, geometric);

  // Wrapped diffuse with a red bleed where light turns to shadow, as in living tissue.
  float nl = dot(n, key);
  float wrap = clamp((nl + 0.45) / 1.45, 0.0, 1.0);
  vec3 bleed = vec3(1.0, 0.16, 0.08) * smoothstep(0.0, 0.45, wrap) * smoothstep(0.85, 0.3, wrap);
  vec3 sun = vec3(1.0, 0.94, 0.88) * 3.4;
  vec3 c = albedo * sun * (wrap * wrap * mix(0.22, 1.0, lit));
  c += albedo * bleed * 0.75 * mix(0.5, 1.0, lit) * deep;

  vec3 fill = normalize(right * 0.75 - up * 0.15 - forward * 0.5);
  c += albedo * vec3(0.75, 0.55, 0.6) * max(dot(n, fill), 0.0) * 0.75 * deep;
  c += albedo * mix(vec3(0.22, 0.05, 0.05), vec3(0.5, 0.4, 0.4), n.y * 0.5 + 0.5) * 0.55 * deep;

  // Thin walls glow when lit from behind.
  c += vec3(0.5, 0.025, 0.012) * (1.0 - v_thickness) * (0.12 + pow(1.0 - max(dot(geometric, view), 0.0), 2.0)) * 0.55 * deep * (1.0 - fat);

  // Wet coat: a sharp lobe over a broad one.
  vec3 coat = normalize(mix(geometric, n, 0.7) + 0.035 * (vec3(noise(v_rest * 55.0), noise(v_rest * 55.0 + 5.0), noise(v_rest * 55.0 + 9.0)) - 0.5));
  float wet = (1.0 - lumen * 0.8) * mix(0.35, 1.0, ao);
  c += sun * ggx(coat, view, key, 0.17, 0.04) * lit * wet * 0.8;
  c += sun * ggx(n, view, key, 0.46, 0.035) * lit * wet * 0.7;
  c += vec3(1.0, 0.7, 0.72) * ggx(coat, view, fill, 0.2, 0.04) * 1.4 * wet;
  float fresnel = 0.03 + 0.62 * pow(1.0 - max(dot(coat, view), 0.0), 5.0);
  c += studio(reflect(-view, coat)) * fresnel * wet * mix(0.5, 1.0, ao);

  // Rim light from behind, on both sides.
  float edge = pow(1.0 - max(dot(n, view), 0.0), 2.6) * deep;
  float side = dot(n, right);
  c += edge * (vec3(0.95, 0.12, 0.1) * smoothstep(-0.2, 0.8, side) + vec3(0.42, 0.24, 0.5) * smoothstep(-0.2, 0.8, -side)) * (0.75 + 0.3 * u[10].x);

  c *= mix(0.45, 1.0, ao);
  float depth = dot(v_world - u[8].xyz, forward);
  color = vec4(fogged(c, depth), depth);
}
