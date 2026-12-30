//#include common
//#include display
in vec3 v_world;
in vec3 v_local;
in vec3 v_normal;
in vec3 v_tangent;
in vec4 v_coords;
flat in int v_material;
uniform highp sampler2DShadow u_shadow;
out vec4 color;

const float PI = 3.14159265;

struct Surface {
  vec3 albedo;
  float metal;
  float rough_along;
  float rough_across;
  vec3 bend;      // change of the normal, in local space
  float cavity;
};

// One softbox of the studio, placed by azimuth and elevation. `slant` leans it, so that
// its reflection slides along the blade while the camera turns.
float softbox(float azimuth, float elevation, float at, float half_width, float low, float high, float slant, float soft) {
  float d = azimuth - at - slant * elevation;
  d = abs(d - 2.0 * PI * floor(d / (2.0 * PI) + 0.5));
  float side = 1.0 - smoothstep(half_width - min(soft, half_width), half_width + soft, d);
  float height = smoothstep(low - soft, low + soft, elevation) * (1.0 - smoothstep(high - soft, high + soft, elevation));
  return side * height * (half_width / (half_width + soft * 0.35));
}

// What the steel sees: a dark room with a few lamps and cards around the sword.
vec3 studio(vec3 d, float rough) {
  float turn = u[9].z;
  float azimuth = atan(d.x, d.z) + turn;
  float elevation = asin(clamp(d.y, -1.0, 1.0));
  float soft = 0.025 + rough * 0.9;
  vec3 c = mix(vec3(0.014, 0.012, 0.011), vec3(0.06, 0.064, 0.074), smoothstep(-0.6, 0.35, elevation));
  c += vec3(0.08, 0.08, 0.09) * smoothstep(0.3, 1.2, elevation);
  c += vec3(3.4, 3.2, 2.9) * softbox(azimuth, elevation, 0.95, 0.12, -0.6, 0.9, 1.5, soft);
  c += vec3(0.62, 0.68, 0.8) * softbox(azimuth, elevation, -0.5, 0.36, -0.5, 0.75, -1.9, soft + 0.07);
  c += vec3(2.2, 1.95, 1.65) * softbox(azimuth, elevation, 2.55, 0.16, -0.5, 1.0, -1.5, soft);
  c += vec3(1.3, 1.5, 1.9) * softbox(azimuth, elevation, -2.15, 0.22, -0.45, 0.8, 1.4, soft);
  c += vec3(0.75, 0.7, 0.64) * softbox(azimuth, elevation, 0.35, 0.3, -0.2, 0.02, 3.2, soft + 0.04);
  c += vec3(0.32, 0.3, 0.29) * softbox(azimuth, elevation, 0.0, 3.2, 0.1, 0.2, 0.0, soft + 0.03);
  c += vec3(1.8) * smoothstep(0.85 - soft, 1.15 + soft, elevation);
  // Steep bands all around: their reflections travel the length of the blade during the orbit.
  float period = 2.0 * PI / 3.0;
  float phase = fract((azimuth - 3.6 * elevation) / period);
  float offset = abs(phase - 0.5) * period;
  float shade = min(phase, 1.0 - phase) * period;
  float reach = 0.17 + rough * 0.6;
  float within = smoothstep(-0.7, -0.3, elevation) * (1.0 - smoothstep(0.4, 0.8, elevation));
  c *= 1.0 - 0.65 * exp(-shade * shade / (reach * reach * 3.0)) * within;
  c += vec3(2.0, 1.95, 1.85) * exp(-offset * offset / (reach * reach)) * within * (0.17 / reach);
  // Thin dark gaps between the cards keep the reflections crisp.
  c *= 1.0 - 0.55 * softbox(azimuth, elevation, 0.5, 0.06, -1.0, 0.9, 1.5, soft) - 0.5 * softbox(azimuth, elevation, -1.4, 0.12, -1.0, 0.9, -0.8, soft);
  return c;
}

float shadow() {
  vec4 clip = light_projection() * vec4(v_world + normalize(v_normal) * 0.018, 1.0);
  vec3 p = clip.xyz * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(u_shadow, 0));
  // The penumbra widens with the height above the floor.
  // Sharp where the point enters the stone, softer with the height of the caster.
  float spread = v_material == 3 ? mix(1.5, 8.0, smoothstep(0.0, 3.5, length(v_world.xz))) : 1.3;
  float sum = 0.0;
  float turn = hash(vec3(gl_FragCoord.xy, 3.0)) * 6.283;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * spread;
    float a = float(i) * 2.39996 + turn;
    sum += texture(u_shadow, vec3(p.xy + vec2(cos(a), sin(a)) * r * texel, p.z - 0.0012));
  }
  return sum / 12.0;
}

// Fades a detail of the given frequency before it turns into shimmer.
float resolvable(float coordinate, float frequency) {
  return clamp(1.4 - fwidth(coordinate) * frequency * 1.6, 0.0, 1.0);
}

// Sparse short scratches: one random segment in some cells of a grid.
float scratches(vec2 p, float cell, float seed, float angle_spread) {
  vec2 q = p / cell;
  float result = 0.0;
  float width = max(fwidth(q.x) + fwidth(q.y), 0.008);
  for (int dx = -1; dx <= 1; dx++) {
    for (int dy = -1; dy <= 1; dy++) {
      vec2 id = floor(q) + vec2(dx, dy);
      if (hash(vec3(id, seed)) < 0.45) continue;
      vec2 center = id + vec2(hash(vec3(id, seed + 1.0)), hash(vec3(id, seed + 2.0)));
      float a = (hash(vec3(id, seed + 3.0)) - 0.5) * angle_spread + 1.5708;
      vec2 dir = vec2(cos(a), sin(a));
      float len = 0.25 + 0.7 * hash(vec3(id, seed + 4.0));
      vec2 rel = q - center;
      float t = clamp(dot(rel, dir), -len, len);
      float dist = length(rel - dir * t);
      float line = 1.0 - smoothstep(0.0, width, dist);
      result = max(result, line * (1.0 - abs(t) / len) * min(1.0, 0.02 / width));
    }
  }
  return result;
}

// Soft overlapping hammer marks, as a smooth change of slope.
vec3 hammered(vec3 p) {
  return vec3(noise(p), noise(p + 13.7), noise(p + 31.3)) - 0.5;
}

struct Rust {
  float spot;
  float stain;
  vec2 slope;     // shallow pit under the spot
};

// Small pits of rust with ragged soft rims, each inside a dark stain.
Rust rust_spots(vec2 p, float density) {
  const float cell = 0.036;
  Rust r = Rust(0.0, 0.0, vec2(0.0));
  float fade = resolvable(p.x, 28.0);
  vec2 q = p / cell + (vec2(noise(vec3(p * 75.0, 1.0)), noise(vec3(p * 75.0, 2.0))) - 0.5) * 0.45;
  for (int dx = -1; dx <= 1; dx++) {
    for (int dy = -1; dy <= 1; dy++) {
      vec2 id = floor(q) + vec2(dx, dy);
      if (hash(vec3(id, 61.0)) > density) continue;
      vec2 rel = q - id - 0.2 - 0.6 * vec2(hash(vec3(id, 62.0)), hash(vec3(id, 63.0)));
      float size = 0.12 + 0.24 * pow(hash(vec3(id, 64.0)), 2.0);
      float d = length(rel);
      float spot = (1.0 - smoothstep(size * 0.15, size * 1.4, d)) * fade;
      r.spot = max(r.spot, spot);
      r.stain = max(r.stain, (1.0 - smoothstep(size * 0.8, size * 3.2, d)) * 0.8 * fade);
      r.slope -= rel / size * spot * 0.3;
    }
  }
  return r;
}

Surface blade() {
  float s = v_coords.x;
  float across = abs(v_coords.y);
  float hollow = v_coords.z;
  float nick = v_coords.w;
  vec3 p = v_local;
  float face = sign(p.z);
  Surface m;
  m.albedo = u[14].rgb;
  m.metal = 1.0;
  m.rough_along = 0.14;
  m.rough_across = 0.32;
  m.cavity = 1.0 - hollow * 0.14;

  // Polish lines run along the blade.
  float fine = (noise(vec3(p.x * 240.0, p.y * 2.2, face * 3.0)) - 0.5) * resolvable(p.x, 240.0);
  float broad = (noise(vec3(p.x * 75.0, p.y * 0.9, face * 7.0)) - 0.5) * resolvable(p.x, 75.0);
  m.bend = vec3(fine * 0.09 + broad * 0.07, 0.0, 0.0);
  m.albedo *= 1.0 + fine * 0.24 + broad * 0.2;
  m.rough_along += broad * 0.1;

  float cloud = fbm(vec3(p.x * 9.0, p.y * 2.3, face * 2.0));
  float stain = fbm(vec3(p.x * 26.0, p.y * 9.0, face * 5.0));
  float near_guard = smoothstep(1.25, 0.0, s + (cloud - 0.5) * 0.9);
  float shoulder = hollow * 0.85 + 0.15 * step(across, 0.5);
  float patina = clamp(shoulder * (0.45 + 0.75 * smoothstep(0.25, 0.7, cloud)) + near_guard * 0.9 + smoothstep(0.55, 0.8, stain) * 0.45, 0.0, 1.0);
  // The bevel is honed bright; only the flats and the fuller hold the dark film.
  float honed = smoothstep(0.66, 0.85, across);
  patina *= 1.0 - honed * 0.8;
  m.albedo = mix(m.albedo, u[15].rgb * (0.8 + 0.5 * stain), patina * 0.82);
  m.rough_along += patina * 0.17;
  m.rough_across += patina * 0.12;
  m.rough_across -= honed * 0.12;
  m.rough_along -= honed * 0.04;

  float scratch = scratches(p.xy + face * 3.7, 0.16, 11.0, 0.9) + 0.7 * scratches(p.xy - face * 1.3, 0.34, 23.0, 2.6);
  scratch = clamp(scratch, 0.0, 1.0) * (1.0 - hollow * 0.6);
  m.albedo = mix(m.albedo, vec3(0.72), scratch * 0.55);
  m.rough_along = mix(m.rough_along, 0.34, scratch);
  m.bend.x += scratch * 0.09;

  float density = max(hollow * smoothstep(1.6, 0.1, s) * 0.42, smoothstep(0.4, 0.04, s) * 0.36) * (0.4 + 1.2 * cloud);
  Rust rust = rust_spots(p.xy + face * 5.3, density);
  m.albedo = mix(m.albedo, m.albedo * vec3(0.42, 0.34, 0.27), rust.stain);
  m.rough_along = mix(m.rough_along, 0.45, rust.stain);
  m.albedo = mix(m.albedo, u[16].rgb * (0.55 + 0.7 * stain), rust.spot);
  m.metal = 1.0 - rust.spot;
  m.rough_along = mix(m.rough_along, 0.95, rust.spot);
  m.rough_across = mix(m.rough_across, 0.95, rust.spot);
  m.bend.xy += rust.slope * face;

  // A fresh dent shows bright rough metal.
  m.albedo = mix(m.albedo, vec3(0.66, 0.67, 0.68), nick);
  m.rough_along = mix(m.rough_along, 0.24, nick);

  // Dark specks of old pitting.
  float pit = smoothstep(0.82, 0.93, noise(vec3(p.x * 120.0, p.y * 120.0, face * 4.0))) * resolvable(p.x, 120.0);
  m.albedo *= 1.0 - pit * 0.32 *smoothstep(0.4, 0.7, cloud + patina * 0.3);
  return m;
}

Surface forged() {
  vec3 p = v_local;
  Surface m;
  float cloud = fbm(p * 5.5);
  float stain = fbm(p * 19.0 + 4.0);
  m.metal = 1.0;
  m.albedo = u[14].rgb * 0.62 * (0.75 + 0.5 * stain);
  m.rough_along = 0.36;
  m.rough_across = 0.46;
  vec3 dent = hammered(p * 11.0);
  float grain = noise(p * 90.0) - 0.5;
  m.bend = dent * 0.3 + vec3(grain, noise(p * 90.0 + 5.0) - 0.5, noise(p * 90.0 + 9.0) - 0.5) * 0.02 *resolvable(p.x + p.y, 90.0);
  float recess = v_coords.z;
  float patina = clamp(smoothstep(0.36, 0.68, cloud) * 0.85 + recess * 0.6, 0.0, 1.0);
  m.albedo = mix(m.albedo, u[15].rgb * 0.65, patina);
  m.rough_along += patina * 0.16;
  m.rough_across += patina * 0.12;
  float scratch = scratches(vec2(p.x + p.z, p.y), 0.11, 37.0, 3.1);
  m.albedo = mix(m.albedo, vec3(0.62), scratch * 0.5);
  float rust = smoothstep(0.66, 0.8, stain) * smoothstep(0.45, 0.75, cloud + recess * 0.3);
  m.albedo = mix(m.albedo, u[16].rgb, rust);
  m.metal = 1.0 - rust * 0.75;
  m.rough_along = mix(m.rough_along, 0.7, rust);
  m.rough_across = mix(m.rough_across, 0.7, rust);
  m.cavity = 1.0 - recess * 0.25;
  return m;
}

// The cross-guard: one forged bar. Its hammer dents are in the geometry.
Surface guard() {
  vec3 p = v_local;
  Surface m;
  float dent = v_coords.z;
  float cloud = fbm(p * 3.0);
  m.metal = 1.0;
  m.albedo = u[14].rgb * 0.6 * (0.9 + 0.2 * cloud);
  float patina = clamp(dent * 0.55 + smoothstep(0.45, 0.8, cloud) * 0.35, 0.0, 1.0);
  m.albedo = mix(m.albedo, u[15].rgb * 0.75, patina);
  m.rough_along = 0.33 + patina * 0.14;
  m.rough_across = 0.4 + patina * 0.12;
  m.bend = (vec3(noise(p * 70.0), noise(p * 70.0 + 5.0), noise(p * 70.0 + 9.0)) - 0.5) * 0.025 * resolvable(p.x + p.y, 70.0);
  float scratch = scratches(vec2(p.x + p.z, p.y), 0.11, 37.0, 3.1);
  m.albedo = mix(m.albedo, vec3(0.6), scratch * 0.3);
  float joint = exp(-p.x * p.x * 14.0) * smoothstep(u[15].w + 0.09, u[15].w, p.y);
  Rust rust = rust_spots(vec2(p.x, p.y + p.z), joint * 0.55 + dent * 0.05);
  m.albedo = mix(m.albedo, m.albedo * vec3(0.42, 0.34, 0.27), rust.stain);
  m.albedo = mix(m.albedo, u[16].rgb, rust.spot);
  m.metal = 1.0 - rust.spot;
  m.rough_along = mix(m.rough_along, 0.95, rust.spot);
  m.rough_across = mix(m.rough_across, 0.95, rust.spot);
  m.cavity = 1.0 - dent * 0.12;
  return m;
}

float grain_height(vec3 p) {
  float crease = smoothstep(0.62, 0.86, noise(p * vec3(22.0, 95.0, 22.0)));
  return noise(p * 115.0) * 0.45 + noise(p * 45.0) * 0.4 - crease * 0.4;
}

// Dark leather: one brown, shaped by the hand, fine pores and creases, a soft sheen.
Surface leather() {
  vec3 p = v_local;
  float turn = fract(v_coords.y);
  float seam = turn > 0.5 ? turn - 1.0 : turn;
  float risers = v_coords.z;
  float hand = smoothstep(0.0, 1.0, v_coords.w);
  Surface m;
  m.metal = 0.0;
  float tone = noise(p * 6.0) * 0.65 + noise(p * 15.0) * 0.35;
  m.albedo = u[17].rgb * (0.8 + 0.45 * tone);
  // Grease and sweat darken and smooth what the hand holds.
  m.albedo *= mix(1.0, 0.6, hand);
  m.rough_along = mix(0.8, 0.6, hand);
  m.rough_across = m.rough_along;
  float fine = resolvable(p.y, 60.0);
  float pores = smoothstep(0.62, 0.85, noise(p * 125.0)) * fine;
  float creases = smoothstep(0.66, 0.86, noise(p * vec3(22.0, 95.0, 22.0))) * fine;
  m.albedo *= 1.0 - pores * 0.35 - creases * 0.38;
  float e = 0.004;
  float h = grain_height(p);
  vec3 slope = vec3(grain_height(p + vec3(e, 0, 0)), grain_height(p + vec3(0, e, 0)), grain_height(p + vec3(0, 0, e))) - h;
  m.bend = -slope * 0.45 *(1.0 - hand * 0.5) * fine;
  // The overlap of the strip: a dark crease under a lip that wear has made paler.
  float crease = 1.0 - smoothstep(0.0, 0.085, abs(seam + 0.045));
  float lip = 1.0 - smoothstep(0.0, 0.09, abs(seam + 0.16));
  m.albedo *= 1.0 + 0.55 * max(lip * 0.8, risers) * (0.6 + 0.6 * tone);
  m.albedo *= 1.0 - crease * 0.75;
  m.cavity = 1.0 - crease * 0.6;
  return m;
}

// How much of the fragment looks into the crack.
float hole = 0.0;

Surface stone() {
  vec3 p = v_world;
  Surface m;
  m.metal = 0.0;
  float cloud = fbm(p * 0.7);
  float grit = fbm(p * 5.0);
  float pits = smoothstep(0.76, 0.9, noise(p * 14.0)) * smoothstep(0.4, 0.75, noise(p * 2.3)) * resolvable(p.x, 14.0);
  float vein = 1.0 - smoothstep(0.0, 0.012, abs(fbm(p * vec3(0.4, 1.0, 0.6) + 11.0) - 0.5));
  // Joints between large slabs, slightly irregular.
  vec2 slab = p.xz * 0.19 + vec2(0.43, 0.31) + (vec2(noise(p * 1.7), noise(p * 1.7 + 8.0)) - 0.5) * 0.025;
  slab.x += step(1.0, mod(slab.y, 2.0)) * 0.5;
  vec2 gap = 0.5 - abs(fract(slab) - 0.5);
  float joint = 1.0 - smoothstep(0.004, 0.014, min(gap.x, gap.y));
  float tint = hash(vec3(floor(slab), 5.0));
  m.albedo = u[18].rgb * (0.3 + 0.9 * cloud + 0.35 * grit) * (0.8 + 0.4 * tint) * (1.0 - pits * 0.45);
  m.albedo += vec3(0.02, 0.018, 0.016) * vein * grit;
  m.albedo *= 1.0 - joint * 0.52;
  m.rough_along = 0.6 + 0.25 * grit;
  m.rough_across = m.rough_along;
  float e = 0.04;
  float h = fbm(p * 2.6);
  m.bend = vec3(h - fbm((p + vec3(e, 0, 0)) * 2.6), 0.0, h - fbm((p + vec3(0, 0, e)) * 2.6)) * 3.2;
  m.cavity = 1.0 - pits * 0.3 - joint * 0.6;

  // The narrow crack that holds the point: it runs along the flat of the blade.
  float x = p.x - 0.025;
  float away = smoothstep(0.1, 0.6, abs(x));
  float line = ((noise(vec3(x * 2.6, 3.0, 0.0)) - 0.5) * 0.22 + (noise(vec3(x * 11.0, 7.0, 0.0)) - 0.5) * 0.04) * away;
  float reach = 1.0 - smoothstep(0.3, x < 0.0 ? 1.5 : 2.1, abs(x));
  float width = 0.034 * reach * (1.0 - away * 0.75 * noise(vec3(x * 7.0, 1.0, 0.0)));
  line += (noise(vec3(x * 34.0, 9.0, 0.0)) - 0.5) * 0.016 * away;
  float off = p.z - line;
  float soften = fwidth(off) + 0.003;
  float inside = width > 0.0 ? 1.0 - smoothstep(width - soften, width + soften, abs(off)) : 0.0;
  float rim = (1.0 - smoothstep(width, width + 0.05, abs(off))) * (1.0 - inside) * reach;
  m.albedo *= 1.0 + rim * 0.5 * step(off, 0.0) - rim * 0.25 * step(0.0, off);
  m.bend.z -= sign(off) * rim * 0.9;
  m.cavity *= 1.0 - inside;
  hole = inside;
  return m;
}

// Anisotropic GGX for one directional lamp.
vec3 lamp(vec3 dir, vec3 radiance, vec3 n, vec3 t, vec3 b, vec3 v, vec3 f0, vec3 diffuse, float at, float ab) {
  float nl = dot(n, dir);
  if (nl <= 0.0) return vec3(0.0);
  float nv = max(dot(n, v), 0.001);
  vec3 h = normalize(dir + v);
  float th = dot(t, h) / at;
  float bh = dot(b, h) / ab;
  float nh = max(dot(n, h), 0.0);
  float k = th * th + bh * bh + nh * nh;
  float D = 1.0 / (PI * at * ab * k * k);
  float gv = nl * length(vec3(at * dot(t, v), ab * dot(b, v), nv));
  float gl = nv * length(vec3(at * dot(t, dir), ab * dot(b, dir), nl));
  float V = 0.5 / max(gv + gl, 1e-4);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - max(dot(dir, h), 0.0), 5.0);
  return (diffuse / PI + min(D * V, 60.0) * F) * radiance * nl;
}

void main() {
  Surface m;
  if (v_material == 0) m = blade();
  else if (v_material == 1) m = forged();
  else if (v_material == 2) m = leather();
  else if (v_material == 4) m = guard();
  else m = stone();

  vec3 v = normalize(u[8].xyz - v_world);
  vec3 ng = normalize(v_normal);
  if (dot(ng, v) < -0.2) ng = -ng;
  vec3 bend = v_material == 3 ? m.bend : lean(m.bend);
  vec3 n = normalize(ng + bend - ng * dot(ng, bend));
  vec3 t = normalize(v_tangent - n * dot(v_tangent, n));
  vec3 b = cross(n, t);

  // Widens the highlight where the surface curves faster than the pixels can follow.
  vec3 dx = dFdx(ng);
  vec3 dy = dFdy(ng);
  float variance = min((dot(dx, dx) + dot(dy, dy)) * 0.35, 0.12);
  float along = sqrt(m.rough_along * m.rough_along + variance);
  float across = sqrt(m.rough_across * m.rough_across + variance);

  float nv = clamp(dot(n, v), 0.001, 1.0);
  vec3 f0 = mix(vec3(0.04), m.albedo, m.metal);
  vec3 diffuse = m.albedo * (1.0 - m.metal);
  float lit = shadow();

  // Environment: the reflection is smeared across the polish lines.
  float spread = max(across * across - along * along, 0.0) * 1.5;
  vec3 reflected = vec3(0.0);
  if (m.metal > 0.02) {
    float total = 0.0;
    for (int i = -4; i <= 4; i++) {
      float x = float(i) / 4.0;
      float w = exp(-x * x * 2.2);
      vec3 r = reflect(-v, normalize(n + b * x * spread));
      reflected += studio(r, along) * w;
      total += w;
    }
    reflected /= total;
  } else {
    reflected = studio(reflect(-v, n), along);
  }
  vec3 fresnel = f0 + (max(vec3(1.0 - along), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 ambient = studio(normalize(n + vec3(0.0, 0.35, 0.0)), 1.0) * 0.8;
  // Oiled leather reflects less than a smooth dielectric.
  float gloss = v_material == 2 ? 0.45 : 1.0;
  fresnel *= gloss;
  f0 *= gloss;

  // Soft occlusion where the parts meet and where the point nears the stone.
  float occlusion = m.cavity;
  if (v_material == 0) occlusion *= mix(0.45, 1.0, smoothstep(0.0, 0.3, v_coords.x));
  if (v_material == 2) occlusion *= smoothstep(-0.02, 0.09, v_coords.x) * smoothstep(1.02, 0.92, v_coords.x) * 0.55 + 0.45;
  if (v_material == 0) occlusion *= mix(0.3, 1.0, smoothstep(0.0, 0.3, v_world.y - u[14].w));
  if (v_material == 3) {
    float r = dot(v_world.xz, v_world.xz);
    occlusion *= 1.0 - 0.55 * exp(-r * 45.0) - 0.25 * exp(-r * 5.0);
  }

  float dim = v_material == 3 ? 0.3 : 1.0;
  vec3 c = (reflected * fresnel * (v_material == 3 ? 0.08 : 1.0) + ambient * diffuse) * occlusion;
  float at = max(along * along, 0.008);
  float ab = max(across * across, 0.008);
  vec3 key = u[10].xyz;
  c += lamp(key, vec3(2.6, 2.4, 2.15) * dim, n, t, b, v, f0, diffuse, at, ab) * lit * occlusion;
  vec3 ahead = normalize(vec3(u[13].x, 0.0, u[13].z));
  vec3 side = normalize(u[11].xyz);
  vec3 fill = normalize(side * 0.9 - ahead * 0.5 + vec3(0.0, 0.15, 0.0));
  vec3 rim = normalize(ahead * 0.7 - side * 0.65 + vec3(0.0, 0.3, 0.0));
  c += lamp(fill, vec3(0.35, 0.42, 0.55) * dim, n, t, b, v, f0, diffuse, at, ab);
  if (v_material != 3) c += lamp(rim, vec3(1.45, 1.28, 1.08), n, t, b, v, f0, diffuse, max(at, 0.06), max(ab, 0.06));
  // Under the lamps the shadowed floor still reads as stone.
  if (v_material == 3) {
    c *= 0.5 + 0.5 * lit;
    c *= 0.75 + 0.9 * exp(-dot(v_world.xz, v_world.xz) * 0.09);
    float far = smoothstep(2.0, 10.0, length(v_world.xz));
    c *= 1.0 - hole * 0.94;
    c = mix(c, backdrop(-v), far);
  }
  color = vec4(display(c), 1.0);
}
