//#include common
//#include coat_color
//#include shading
in vec3 v_world;
in vec3 v_normal;
in vec3 v_comb;
in vec4 v_look;
in vec4 v_rest;
in float v_h;
in float v_ao;
in float v_len;
in float v_pressed;
out vec4 color;

// Coverage of one layer of strands: each cell of a jittered grid grows one tapered hair.
float strands(vec3 q, vec3 n, float h, float aa, float thick, out float shade) {
  vec3 cell = floor(q - 0.5);
  float cover = 0.0;
  shade = 0.5;
  for (int i = 0; i < 8; i++) {
    vec3 c = cell + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    vec3 r = hash33(c);
    vec3 d = q - c - 0.15 - r * 0.7;
    float off = dot(d, n);
    if (abs(off) > 0.75) continue;
    float reach = 0.55 + 0.45 * fract(r.x * 7.13 + r.z * 3.7);
    if (h > reach) continue;
    float radius = thick * (1.0 - 0.72 * h / reach);
    float a = smoothstep(radius + aa, radius - aa, length(d - n * off));
    if (a > cover) {
      cover = a;
      shade = r.y;
    }
  }
  return cover;
}

// The mouth in the shape of a small w, and the open mouth of a yawn.
vec3 mouth(vec3 p, vec3 base, float px, out float bare, out float velvet) {
  bare = 0.0;
  velvet = 0.0;
  if (p.z < 0.3 || p.y > -0.15 || abs(p.x) > 0.13) return base;
  vec2 m = vec2(abs(p.x), p.y);
  float open = u[10].z;
  float d = segment(m, vec2(0.0, -0.180), vec2(0.0, -0.214));
  d = min(d, segment(m, vec2(0.0, -0.214), vec2(0.016, -0.231)));
  d = min(d, segment(m, vec2(0.016, -0.231), vec2(0.035, -0.236)));
  d = min(d, segment(m, vec2(0.035, -0.236), vec2(0.053, -0.231)));
  d = min(d, segment(m, vec2(0.053, -0.231), vec2(0.068, -0.218)));
  d = min(d, segment(m, vec2(0.068, -0.218), vec2(0.078, -0.201)));
  // Solid velvet along the line, so that loose strands never break it into specks.
  velvet = smoothstep(0.040, 0.018, d);
  float line = smoothstep(0.0072 + px, 0.0072 - px, d);
  float hole = 0.0;
  if (open > 0.03) {
    vec2 o = vec2(p.x / (0.020 + 0.042 * open), (p.y + 0.236 + 0.040 * open) / (0.006 + 0.052 * open));
    hole = smoothstep(1.12, 0.92, length(o));
    float tongue = smoothstep(1.0, 0.85, length((o - vec2(0.0, -0.45)) / vec2(0.65, 0.55)));
    vec3 inside = mix(vec3(0.10, 0.012, 0.018), u[18].rgb, tongue);
    base = mix(base, inside, hole);
  }
  bare = hole;
  return mix(base, vec3(0.060, 0.012, 0.010), line * (1.0 - hole * 0.6));
}

void main() {
  int part = int(v_look.w + 0.5);
  float bare;
  vec3 albedo = coat_color(v_look, v_rest.w, bare);
  float px = length(fwidth(v_look.xyz)) * 0.7;
  float lips = 0.0;
  float velvet = 0.0;
  if (part == 1) {
    albedo = mouth(v_look.xyz, albedo, px, lips, velvet);
    // A dark rim draws the shape of the eyes.
    float e = eye_distance(v_look.xyz);
    // Around the eyes the short fur is dense, so that the lids have no holes and no edge.
    if (v_look.z > 0.22) velvet = max(velvet, smoothstep(1.55, 1.15, e));
    // The coat around a closed eye takes the colors of the lids.
    float lidded = u[9].w * smoothstep(1.55, 1.0, e) * smoothstep(-0.055, 0.075, v_look.y);
    if (v_look.z > 0.22) {
      albedo = mix(albedo, mix(u[15].rgb, u[14].rgb, 0.3), lidded * 0.62);
      // The line of a shut eye: an arch when content, a cup when asleep.
      vec2 q = (vec2(abs(v_look.x), v_look.y) - EYE_AT) / EYE_R;
      float curve = 1.0 - min(q.x * q.x, 1.0);
      float meet = mix(-0.02 - 0.36 * curve, -0.34 + 0.36 * curve, u[10].y);
      float thick = 0.085 * (0.45 + 0.55 * curve);
      float liner = smoothstep(thick + 0.035, thick - 0.025, abs(q.y - meet)) * smoothstep(1.0, 0.82, abs(q.x));
      albedo = mix(albedo, vec3(0.045, 0.014, 0.008), liner * smoothstep(0.86, 0.93, u[9].w));
    }
  }
  bare = max(bare, lips);

  float alpha = 1.0;
  float shade = 0.5;
  float clump = 0.5;
  float lit_h = v_h;
  if (v_h > 0.0) {
    if (v_len < 0.004 || bare > 0.35) discard;
    float spacing = u[12].z;
    // Short fur is finer, so that the face stays smooth.
    float fine = mix(1.35, 1.0, smoothstep(0.02, 0.07, v_len));
    vec3 q = v_look.xyz / spacing * fine;
    // Tips gather in soft locks.
    vec3 lock = floor(q * 0.22);
    vec3 centre = (lock + 0.3 + 0.4 * hash33(lock)) / 0.22;
    q += (q - centre) * v_h * v_h * 0.30;
    clump = hash13(lock);
    if (v_h > 0.70 + 0.30 * clump && velvet < 0.5) discard;
    float aa = max(length(fwidth(v_look.xyz)) / spacing * fine * 0.55, 0.06);
    alpha = strands(q, v_rest.xyz, v_h, aa, 0.66 + v_pressed * 0.1, shade);
    // A dense undercoat closes the gaps near the skin.
    if (v_h < 0.36) {
      float other;
      float under = strands(q * 1.9 + 7.3, v_rest.xyz, v_h * 2.2, aa * 1.9, 0.72, other);
      if (under > alpha) {
        alpha = under;
        shade = other * 0.7;
      }
    }
    alpha *= 1.0 - smoothstep(0.75, 1.02, v_h) * 0.45;
    alpha = mix(alpha, 1.0, velvet);
    if (velvet > 0.0) {
      // The solid fur keeps the grain of strands: tips catch the light, the gaps between them do not.
      float tone;
      // Cells drawn out downwards, so that the grain reads as hairs and not as sand.
      float grain = strands(q * vec3(1.25, 0.50, 1.25) + 3.1, v_rest.xyz, 0.30, aa, 0.72, tone);
      lit_h = mix(v_h, v_h * 0.45 + 0.24 + 0.34 * grain * (0.5 + 0.5 * tone), velvet);
      albedo *= mix(1.0, 0.91 + 0.10 * grain * (0.6 + 0.4 * tone), velvet);
      shade = mix(shade, mix(0.35, tone, grain), velvet);
    }
    if (alpha < 0.06) discard;
  }

  vec3 n = normalize(v_normal);
  vec3 view = normalize(EYE - v_world);
  float h = v_len < 0.004 || bare > 0.35 ? 0.80 : lit_h;
  albedo *= 0.86 + 0.28 * shade + 0.10 * (clump - 0.5);
  color = vec4(to_screen(shade_fur(albedo, n, v_comb, view, v_world, h, v_ao, part, shade)), alpha);
}
