// Lighting shared by the muscle and the blood.
uniform vec4 u[30];

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1137, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float ggx(vec3 n, vec3 v, vec3 l, float rough, float f0) {
  vec3 h = normalize(v + l);
  float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 1e-3), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
  float a2 = rough * rough * rough * rough;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float k = rough * rough * 0.5;
  float vis = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  float f = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return a2 / (3.14159 * d * d) * vis * f * nl;
}

// Studio reflected by the wet surface: soft boxes that travel with the camera.
vec3 studio(vec3 r) {
  vec3 right = u[23].xyz, up = u[24].xyz, back = -u[25].xyz;
  vec3 q = vec3(dot(r, right), dot(r, up), dot(r, back));
  vec3 c = vec3(0.012, 0.002, 0.003) + vec3(0.05, 0.02, 0.02) * max(q.y, 0.0);
  float box = smoothstep(0.86, 0.97, dot(q, normalize(vec3(-0.6, 0.62, 0.5))));
  c += vec3(2.4, 2.2, 2.05) * box;
  float strip = smoothstep(0.14, 0.02, abs(q.x - 0.82)) * smoothstep(-0.5, 0.1, q.y) * smoothstep(0.9, 0.2, q.y);
  c += vec3(1.1, 0.75, 0.75) * strip;
  c += vec3(0.5, 0.56, 0.7) * smoothstep(0.93, 0.99, dot(q, normalize(vec3(0.3, 0.85, -0.4))));
  return c;
}

vec3 fogged(vec3 color, float depth) {
  float amount = 1.0 - exp(-u[17].w * max(depth - u[18].x - 0.6, 0.0));
  return mix(color, u[17].rgb, amount);
}
