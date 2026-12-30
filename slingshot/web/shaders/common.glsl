uniform mat4 uView;
uniform mat4 uLight;
uniform vec4 uEye;    // xyz eye, w time
uniform vec4 uRight;  // xyz right, w aspect
uniform vec3 uUp;
uniform vec3 uForward;

const vec3 LIGHT = normalize(vec3(-0.7, 0.48, 0.4));
const vec3 SUN = vec3(3.5, 2.2, 1.15);
const vec3 SKY_HIGH = vec3(0.12, 0.24, 0.56);
const vec3 SKY_MID = vec3(0.55, 0.45, 0.62);
const vec3 HORIZON = vec3(1.25, 0.6, 0.3);
const vec3 BOUNCE = vec3(0.28, 0.21, 0.13);

vec3 environment(vec3 d) {
  float h = d.y;
  vec3 color = mix(HORIZON, SKY_MID, smoothstep(0.0, 0.22, h));
  color = mix(color, SKY_HIGH, smoothstep(0.18, 0.75, h));
  color = mix(color, BOUNCE, smoothstep(0.02, -0.18, h));
  float sun = max(dot(d, LIGHT), 0.0);
  return color + SUN * (pow(sun, 24.0) * 0.28 + pow(sun, 600.0) * 3.0);
}

vec3 ambient(vec3 n) {
  return mix(BOUNCE, vec3(0.3, 0.37, 0.62), n.y * 0.5 + 0.5);
}

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

#ifndef SHADOW
uniform sampler2DShadow uShadow;

float shadowAt(vec3 p, vec3 n) {
  vec4 s = uLight * vec4(p + n * 0.07, 1.0);
  vec3 q = s.xyz * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
  float sum = 0.0;
  const float t = 1.6 / 2048.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) sum += texture(uShadow, vec3(q.xy + vec2(i, j) * t, q.z - 0.0008));
  }
  return sum / 9.0;
}
#endif
