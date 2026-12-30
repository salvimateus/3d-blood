uniform vec4 u[108];

#define VIEW_PROJECTION mat4(u[0], u[1], u[2], u[3])
#define LIGHT_PROJECTION mat4(u[4], u[5], u[6], u[7])
#define EYE u[8].xyz
#define TIME u[8].w
#define KEY u[11].xyz

// A warm sun, a blue sky above and the green of the lawns from below.
const vec3 KEY_COLOR = vec3(2.75, 2.35, 1.80);
const vec3 SKY_LIGHT = vec3(0.52, 0.68, 0.95);
const vec3 BOUNCE_LIGHT = vec3(0.34, 0.30, 0.16);
const vec3 RIM_COLOR = vec3(1.6, 1.30, 0.92);
const vec3 HORIZON = vec3(0.45, 0.68, 0.98);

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

vec3 to_screen(vec3 linear) {
  vec3 x = linear * u[9].w * 0.85;
  vec3 filmic = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(filmic, vec3(1.0 / 2.2));
}

// A studio and a sky in one direction: what glossy surfaces mirror.
vec3 environment(vec3 d) {
  vec3 sky = mix(HORIZON, vec3(0.20, 0.34, 0.60), smoothstep(0.0, 0.7, d.y));
  vec3 color = mix(vec3(0.10, 0.13, 0.045), sky, smoothstep(-0.12, 0.08, d.y));
  color += KEY_COLOR * 1.6 * smoothstep(0.90, 0.985, dot(d, KEY));
  color += vec3(0.5, 0.55, 0.65) * smoothstep(0.80, 0.97, dot(d, normalize(vec3(-KEY.x, 0.35, -KEY.z))));
  return color;
}

vec3 ambient_light(vec3 n) {
  return mix(BOUNCE_LIGHT, SKY_LIGHT, n.y * 0.5 + 0.5);
}

// The two bone rows of a vertex, blended. `skin` is bone, bone and the share of the second.
mat3x4 bone(vec3 skin) {
  int a = 18 + int(skin.x + 0.5) * 3;
  int b = 18 + int(skin.y + 0.5) * 3;
  float w = skin.z;
  return mat3x4(mix(u[a], u[b], w), mix(u[a + 1], u[b + 1], w), mix(u[a + 2], u[b + 2], w));
}

vec3 move_point(mat3x4 m, vec3 p) {
  return vec4(p, 1.0) * m;
}

vec3 move_direction(mat3x4 m, vec3 d) {
  return vec4(d, 0.0) * m;
}
