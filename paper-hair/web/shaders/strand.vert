#version 300 es
// Every render strand is created here from its instance number: no strand geometry is stored.
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D u_guides; // one row per guide, one texel per particle
uniform sampler2D u_roots;  // per map texel: root and length factor, normal and seed
uniform sampler2D u_maps;   // per style and map texel: guide ids and lock, weights
uniform ivec2 u_mapSize;
uniform int u_points;

uniform mat3 u_headRotation;
uniform vec3 u_headPosition;
uniform mat4 u_viewProjection;
uniform vec3 u_eye;
uniform vec3 u_styles;      // from, to, blend
uniform vec2 u_parting;     // x of the parting of both styles, below -1 for none
uniform highp sampler3D u_headField;  // signed distance to the skin that turns with the head
uniform highp sampler3D u_bodyField;  // and to the skin that stays with the body
uniform vec3 u_fieldScale[2];         // position to texture coordinate
uniform vec3 u_fieldBias[2];
uniform float u_fill;                 // widens the strands when there are few of them
uniform float u_wind;                 // 0 to 1
uniform float u_look[9];    // curl, curl pitch, wave, wave length, clump, frizz, width, jitter, lock radius

uniform int u_segments;
uniform float u_morph;      // 0..1 toward half the segments
uniform float u_widthScale;
uniform float u_pixel;      // world size of a pixel at distance 1
uniform float u_ortho;      // world size of a pixel of the orthographic light view, 0 for the camera

out vec3 v_center;   // the point of the strand without its width, for measurements and exports
out vec3 v_position;
out vec3 v_tangent;
out vec3 v_normal;
out float v_along;
out float v_coverage;
out float v_random;
out float v_soft;    // how far the wind has loosened this point

const float TAU = 6.2831853;

float hash(uint n) {
  n = n * 374761393u + 668265263u;
  n = (n ^ (n >> 13)) * 1274126177u;
  n ^= n >> 16;
  return float(n >> 8) / 16777216.0;
}

struct Curve { vec3 p; vec3 d; };

// Catmull-Rom spline through the particles of one guide, with its derivative over t.
Curve guide(int g, float t) {
  float f = clamp(t, 0.0, 1.0) * float(u_points - 1);
  int k = min(int(f), u_points - 2);
  float a = f - float(k);
  vec3 p1 = texelFetch(u_guides, ivec2(k, g), 0).xyz;
  vec3 p2 = texelFetch(u_guides, ivec2(k + 1, g), 0).xyz;
  vec3 p0 = k > 0 ? texelFetch(u_guides, ivec2(k - 1, g), 0).xyz : 2.0 * p1 - p2;
  vec3 p3 = k + 2 < u_points ? texelFetch(u_guides, ivec2(k + 2, g), 0).xyz : 2.0 * p2 - p1;
  vec3 b = p2 - p0;
  vec3 c = 2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3;
  vec3 d = 3.0 * (p1 - p2) + p3 - p0;
  return Curve(p1 + 0.5 * a * (b + a * (c + a * d)), 0.5 * (b + a * (2.0 * c + 3.0 * a * d)) * float(u_points - 1));
}

vec3 guideRoot(int g) { return texelFetch(u_guides, ivec2(0, g), 0).xyz; }

// The strand as the guides of one style carry it: interpolation of their offsets from the root.
Curve carried(int style, ivec2 texel, vec3 root, float t, out int lock) {
  ivec2 at = ivec2(texel.x * 2, texel.y + style * u_mapSize.y);
  vec4 ids = texelFetch(u_maps, at, 0);
  vec3 weights = texelFetch(u_maps, at + ivec2(1, 0), 0).xyz;
  Curve sum = Curve(root, vec3(0.0));
  for (int i = 0; i < 3; i++) {
    int g = int(ids[i] + 0.5);
    Curve c = guide(g, t);
    sum.p += weights[i] * (c.p - guideRoot(g));
    sum.d += weights[i] * c.d;
  }
  lock = int(ids.w + 0.5);
  return sum;
}

// Strands gather around the guide of their lock, and more toward the end, so that a lock tapers.
Curve clumped(Curve c, int lock, float t, vec3 offset) {
  Curve g = guide(lock, t);
  float k = u_look[4] * smoothstep(0.0, 0.6, t);
  k += (1.0 - k) * 0.6 * u_look[4] * smoothstep(0.65, 1.0, t);
  // Wind gathers the hair into loose locks.
  k += (1.0 - k) * 0.22 * u_wind * smoothstep(0.05, 0.4, t);
  // Where the guides of a strand part ways, around a head, their average runs through it: the
  // strand then follows the guide of its lock alone.
  float apart = smoothstep(0.022, 0.060, length(c.p - g.p)) * smoothstep(0.03, 0.15, t);
  k = mix(k, 1.0, apart);
  offset *= 1.0 - 0.72 * smoothstep(0.55, 1.0, t) * (1.0 - 0.7 * u_wind);
  return Curve(mix(c.p, g.p + offset, k), mix(c.d, g.d, k));
}

float field(highp sampler3D volume, int which, vec3 q) {
  vec3 uvw = q * u_fieldScale[which] + u_fieldBias[which];
  if (any(lessThan(uvw, vec3(0.0))) || any(greaterThan(uvw, vec3(1.0)))) return 1.0;
  return textureLod(volume, uvw, 0.0).r;
}

// Interpolation between guides knows nothing of the skin: every point that the field finds under
// its layer is moved out along the gradient, and its tangent turned to lie on the surface.
void lift(inout Curve c, float offset) {
  for (int round = 0; round < 3; round++) {
    vec3 q = transpose(u_headRotation) * (c.p - u_headPosition);
    float head = field(u_headField, 0, q);
    float body = field(u_bodyField, 1, c.p);
    float d = min(head, body);
    if (d >= offset) return;
    const vec2 k = vec2(1.0, -1.0);
    const float e = 0.0018;
    vec3 n = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 axis = i == 0 ? k.xyy : i == 1 ? k.yyx : i == 2 ? k.yxy : k.xxx;
      n += axis * (head < body ? field(u_headField, 0, q + axis * e) : field(u_bodyField, 1, c.p + axis * e));
    }
    n = normalize(n + vec3(0.0, 1e-6, 0.0));
    if (head < body) n = u_headRotation * n;
    c.p += n * (offset - d);
    c.d -= n * dot(c.d, n) * clamp((offset - d) / 0.0015, 0.0, 1.0);
  }
}

struct Strand {
  vec3 root;
  vec3 home;   // the root at rest, in head space
  vec3 normal;
  ivec2 texel;
  float scale;
  float random;
  vec3 spread;
  float lift; // how high over the skin the strand may lie
};

int g_lock;
vec3 g_flow; // from the root to the point, as the guides carry it

Curve shape(Strand s, float along) {
  float t = along * s.scale;
  int lock;
  int from = int(u_styles.x + 0.5);
  int to = int(u_styles.y + 0.5);
  Curve c = carried(to, s.texel, s.root, t, lock);
  g_flow = c.p - s.root;
  c = clumped(c, lock, t, s.spread * u_look[8]);
  int main_lock = lock;
  if (u_styles.z < 1.0) {
    Curve a = carried(from, s.texel, s.root, t, lock);
    a = clumped(a, lock, t, s.spread * u_look[8]);
    c = Curve(mix(a.p, c.p, u_styles.z), mix(a.d, c.d, u_styles.z));
  }
  float len = max(length(c.d), 1e-4);
  vec3 tangent = c.d / len;
  vec3 reference = s.normal;
  vec3 n = reference - tangent * dot(reference, tangent);
  if (dot(n, n) < 1e-4) n = cross(tangent, u_headRotation[0]);
  n = normalize(n);
  vec3 b = cross(tangent, n);
  // Blown guides crumple and part ways. The wave then runs on the true length of the guide, and
  // fades where the guide is compressed, or it would wind into balls.
  float blown = min(2.0 * u_wind, 1.0);
  float open = 1.0;
  if (blown > 0.0) {
    float whole = length(texelFetch(u_guides, ivec2(1, main_lock), 0).xyz - guideRoot(main_lock)) * float(u_points - 1);
    float low = max(t - 0.14, 0.0), high = min(t + 0.14, 1.0);
    float taut = length(guide(main_lock, high).p - guide(main_lock, low).p) / max(whole * (high - low), 1e-4);
    open = mix(1.0, smoothstep(0.60, 0.92, taut), blown);
    len = mix(len, whole, blown);
  }
  // Tension draws the waves out.
  float stretch = 1.0 + 0.3 * u_wind;
  float arc = t * len;
  float ramp = smoothstep(0.03, 0.28, along);
  // Ringlets and waves share their phase inside a lock, so that the locks read.
  float phase = hash(uint(main_lock)) * TAU + (s.random - 0.5) * 0.55;
  if (u_look[0] > 0.0) {
    float pitch = u_look[1] * stretch;
    float turn = arc / pitch * TAU + phase;
    float radius = u_look[0] * ramp * (0.75 + 0.5 * hash(uint(main_lock) + 7u)) * mix(0.45, 1.0, open);
    c.p += radius * (cos(turn) * n + sin(turn) * b);
    c.d += radius * len * TAU / pitch * (cos(turn) * b - sin(turn) * n);
  }
  if (u_look[2] > 0.0) {
    // S waves. The phase follows the height that the hair hangs at, so that neighbor strands
    // bend together whatever their roots, and it rides with the strand when the hair swings.
    vec3 q = transpose(u_headRotation) * (c.p - u_headPosition);
    vec3 outward = normalize(vec3(q.x, 0.0, q.z + 0.012));
    vec3 bend = u_headRotation * normalize(outward * 0.62 + cross(vec3(0.0, 1.0, 0.0), outward) * 0.78);
    float wavelength = u_look[3] * stretch;
    float turn = (arc - s.home.y) / wavelength * TAU +0.8 * sin(2.0 * atan(s.home.x, s.home.z + 0.01)) + (hash(uint(main_lock) + 3u) - 0.5) * 0.35;
    float amplitude = u_look[2] * smoothstep(0.10, 0.45, along) * (0.92 + 0.16 * hash(uint(main_lock) + 5u))
      * mix(0.25, 1.0, open) * (1.0 - 0.1 * u_wind);
    c.p += amplitude * sin(turn) * bend;
    c.d += amplitude * len * TAU / wavelength * cos(turn) * bend;
  }
  // A few loose hairs stray farther, as on a real head.
  float loose = s.random > 0.975 ? 5.0 : 1.0;
  float amount = u_look[5] * loose * along * mix(0.25, 1.0, open);
  c.p += amount * vec3(sin(arc * 61.0 + s.spread.x * 40.0), sin(arc * 53.0 + s.spread.y * 40.0), sin(arc * 47.0 + s.spread.z * 40.0));

  // Each lock keeps its own height over the skin, so that locks lie on it in layers.
  g_lock = main_lock;
  // Blown hair spreads inside its lock, or its strands run side by side with gaps between them.
  c.p += u_wind * along * (s.spread * 0.016 + 0.004 * open * vec3(sin(along * 9.0 + s.random * 40.0), sin(along * 11.0 + s.random * 70.0), sin(along * 7.0 + s.random * 90.0)));
  if (s.lift < 1.0) c.p += u_headRotation * (s.spread * 0.011 * along);
  float layer = s.lift * (0.0040 * hash(uint(main_lock) + 9u) + 0.0012 * s.random);
  lift(c, smoothstep(0.0, 0.05, along) * (0.0007 + layer));
  return c;
}

void main() {
  uint i = uint(gl_InstanceID);
  uvec2 seq = (uvec2(2147483648u) + i * uvec2(3242174889u, 2447445414u)) >> 8;
  vec2 uv = vec2(seq) / 16777216.0;

  vec2 g = clamp(uv * vec2(u_mapSize) - 0.5, vec2(0.0), vec2(u_mapSize) - 1.001);
  ivec2 b = ivec2(g);
  vec2 f = g - vec2(b);
  vec4 r00 = texelFetch(u_roots, ivec2(b.x * 2, b.y), 0), r10 = texelFetch(u_roots, ivec2(b.x * 2 + 2, b.y), 0);
  vec4 r01 = texelFetch(u_roots, ivec2(b.x * 2, b.y + 1), 0), r11 = texelFetch(u_roots, ivec2(b.x * 2 + 2, b.y + 1), 0);
  vec4 root = mix(mix(r00, r10, f.x), mix(r01, r11, f.x), f.y);
  vec3 n00 = texelFetch(u_roots, ivec2(b.x * 2 + 1, b.y), 0).xyz, n11 = texelFetch(u_roots, ivec2(b.x * 2 + 3, b.y + 1), 0).xyz;
  vec3 normal = normalize(mix(n00, n11, 0.5));

  Strand s;
  s.random = hash(i);
  // A dithered texel hides the borders between guide triples, except across a parting.
  ivec2 near = ivec2(clamp(uv * vec2(u_mapSize) + vec2(hash(i + 11u), hash(i + 23u)) * 1.2 - 0.6, vec2(0.0), vec2(u_mapSize) - 1.0));

  // The parting: a strand takes guides of its own side only, and leaves a narrow line of skin.
  float part = u_styles.z < 0.5 ? u_parting.x : u_parting.y;
  if (part > -1.0 && root.y > 0.045 && root.z > -0.028) {
    float side_of_part = root.x >= part ? 1.0 : -1.0;
    float gap = 0.0005 + 0.0016 * hash(i + 61u);
    if (abs(root.x - part) < gap) root.x = part + side_of_part * gap;
    for (int k = 0; k < 9; k++) {
      int x = clamp(near.x + ((k & 1) == 0 ? k / 2 : -(k + 1) / 2), 0, u_mapSize.x - 1);
      if (side_of_part * (texelFetch(u_roots, ivec2(x * 2, near.y), 0).x - part) > 0.0) { near.x = x; break; }
    }
  }

  // The hairline: roots wander across it, the hair thins out, and short baby hairs grow there.
  float edge = 1.0 - smoothstep(0.010, 0.085, uv.y);
  bool baby = hash(i + 71u) < 0.38 * edge;
  vec3 downward = texelFetch(u_roots, ivec2(b.x * 2, 0), 0).xyz - texelFetch(u_roots, ivec2(b.x * 2, 9), 0).xyz;
  downward = normalize(downward + vec3(0.0, -1e-5, 0.0));
  float wander = hash(i + 73u);
  root.xyz += downward * (baby ? 0.0065 * wander * wander : edge * 0.0030 * (wander - 0.45));
  float density = 0.55 + 0.45 * smoothstep(0.0, 0.030, uv.y);

  s.texel = near;
  s.root = u_headRotation * root.xyz + u_headPosition;
  s.home = root.xyz;
  s.normal = u_headRotation * normal;
  // Ends of different lengths look cut by hand.
  float jitter = hash(i + 41u);
  s.scale = root.w * (1.0 - u_look[7] * jitter * jitter * 1.6);
  if (baby) s.scale = 0.035 + 0.075 * hash(i + 79u);
  s.spread = vec3(hash(i + 3u), hash(i + 5u), hash(i + 9u)) - 0.5;
  s.lift = baby ? 0.12 : 1.0;

  int j = gl_VertexID / 2;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  float step = 1.0 / float(u_segments);
  float along = float(j) * step;
  Curve c = shape(s, along);
  if (u_morph > 0.0 && (j & 1) == 1) {
    Curve a = shape(s, along - step);
    Curve d = shape(s, along + step);
    c.p = mix(c.p, 0.5 * (a.p + d.p), u_morph);
    c.d = mix(c.d, 0.5 * (a.d + d.d), u_morph);
  }
  vec3 tangent = normalize(c.d + vec3(1e-7));
  vec3 to_eye = u_ortho > 0.0 ? u_eye : u_eye - c.p;
  float distance = u_ortho > 0.0 ? 1.0 : length(to_eye);
  vec3 across = normalize(cross(tangent, to_eye) + vec3(1e-7));

  float taper = 1.0 - 0.70 * along * along * along;
  float width = u_look[6] * u_widthScale * taper * (0.75 + 0.5 * s.random) * (baby ? 0.5 : 1.0);
  float spreading = 1.0 + 0.35 * u_wind * smoothstep(0.2, 0.8, along);
  float least = u_ortho > 0.0 ? u_ortho : u_pixel * distance * 0.9 * (baby ? 0.65 : u_fill * spreading);
  if (u_ortho > 0.0) {
    v_coverage = clamp(width / least, 0.0, 1.0) * (1.0 - smoothstep(0.90, 1.0, along) * 0.7);
  } else {
    // Equal alphas pick equal samples in alpha-to-coverage, so thin strands would never add up.
    // The body of a strand is opaque and at least a pixel wide, and only its tip fades.
    float tip = smoothstep(0.86, 1.0, along);
    v_coverage = mix(1.0, 0.30 + 0.55 * s.random, tip * tip);
    least *= 1.0 - 0.35 * tip;
    if (baby) v_coverage *= 0.30 + 0.45 * s.random;
  }
  vec3 p = c.p + across * side * max(width, least) * 0.5;

  v_center = c.p;
  v_position = p;
  // Blown locks run each its own way, and narrow highlights would light them one by one. The
  // light then sees the sweep from the root, which neighbors share, and wider lobes.
  float soft = u_wind * smoothstep(0.08, 0.45, along);
  v_tangent = normalize(mix(tangent, normalize(g_flow + tangent * 0.01), 0.85 * soft));
  v_soft = soft;
  v_normal = s.normal;
  v_along = along;
  // Each lock has its own tone, so that the locks read apart.
  v_random = mix(s.random, hash(uint(g_lock) + 17u), 0.55 * (1.0 - 0.8 * soft));
  gl_Position = u_viewProjection * vec4(p, 1.0);
  if (!baby && hash(i + 77u) > density) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
