precision highp float;
precision highp sampler2DShadow;
uniform vec4 u[21];
#define VIEW_PROJ mat4(u[0], u[1], u[2], u[3])
#define LIGHT mat4(u[4], u[5], u[6], u[7])
#define EYE u[8].xyz
#define TIME u[8].w
#define SUN u[9].xyz
#define STAGE int(u[10].y)

const vec3 SUN_COLOR = vec3(1.45, 1.22, 0.92);
const vec3 SKY = vec3(0.50, 0.68, 0.95);
const vec3 BOUNCE = vec3(0.55, 0.38, 0.22);

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

vec3 tone(vec3 c) {
  c *= 0.92;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}

vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
