// 0-3 view projection, 4-7 key light, 8 eye and time, 9 lean, sweep and exposure,
// 10 key direction and yaw, 11-13 camera basis, 14-18 colors.
uniform vec4 u[20];

mat4 view_projection() { return mat4(u[0], u[1], u[2], u[3]); }
mat4 light_projection() { return mat4(u[4], u[5], u[6], u[7]); }

// Leans a direction or a point of the sword, with the point of the blade as the pivot.
vec3 lean(vec3 p) { return vec3(p.x * u[9].x + p.y * u[9].y, p.y * u[9].x - p.x * u[9].y, p.z); }

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

float fbm(vec3 p) {
  return noise(p) * 0.55 + noise(p * 2.13 + 3.1) * 0.29 + noise(p * 4.37 + 7.9) * 0.16;
}

// The visible backdrop: nearly black, with a faint warm pool behind the sword.
vec3 backdrop(vec3 dir) {
  float high = smoothstep(-0.45, 0.5, dir.y);
  vec3 c = mix(vec3(0.0045, 0.004, 0.0042), vec3(0.0095, 0.0095, 0.012), high);
  vec3 ahead = normalize(u[13].xyz);
  float pool = exp(-dot(dir - ahead, dir - ahead) * 22.0);
  return c + vec3(0.016, 0.012, 0.009) * pool;
}
