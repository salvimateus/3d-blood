uniform vec4 u[26];

#define VIEW_PROJECTION mat4(u[0], u[1], u[2], u[3])
#define EYE u[4].xyz
#define TIME u[4].w

vec3 to_screen(vec3 linear) {
  vec3 x = linear * 0.92;
  vec3 filmic = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(filmic, vec3(1.0 / 2.2));
}

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}

// Light falls from the upper left front, a cool fill from the right and a warm rim from behind.
const vec3 KEY = vec3(-0.473, 0.662, 0.581);
const vec3 KEY_COLOR = vec3(1.04, 0.93, 0.80);
const vec3 FILL = vec3(0.806, 0.130, 0.577);
const vec3 FILL_COLOR = vec3(0.20, 0.25, 0.38);
const vec3 RIM_COLOR = vec3(1.0, 0.66, 0.42);

vec3 diffuse_light(vec3 n) {
  float key = clamp((dot(n, KEY) + 0.45) / 1.45, 0.0, 1.0);
  float fill = clamp((dot(n, FILL) + 0.3) / 1.3, 0.0, 1.0);
  vec3 sky = mix(vec3(0.34, 0.24, 0.22), vec3(0.40, 0.38, 0.44), n.y * 0.5 + 0.5);
  return KEY_COLOR * key * 0.82 + FILL_COLOR * fill + sky;
}
