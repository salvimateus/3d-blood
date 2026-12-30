uniform mat4 uView;
uniform mat4 uLight;
uniform vec4 uEye;    // xyz eye, w time
uniform vec4 uRight;  // xyz right, w aspect
uniform vec4 uUp;     // xyz up, w lens
uniform vec3 uForward;

const vec3 LIGHT = normalize(vec3(-0.45, 0.72, 0.5));
const vec3 SUN = vec3(2.5, 1.85, 1.3);

vec3 environment(vec3 d) {
  float h = d.y;
  vec3 color = mix(vec3(1.15, 0.72, 0.46), vec3(0.45, 0.56, 0.85), smoothstep(0.0, 0.3, h));
  color = mix(color, vec3(0.12, 0.25, 0.6), smoothstep(0.25, 0.8, h));
  color = mix(color, vec3(0.34, 0.19, 0.11), smoothstep(0.02, -0.25, h));
  return color + SUN * pow(max(dot(d, LIGHT), 0.0), 300.0);
}

vec3 ambient(vec3 n) {
  return mix(vec3(0.3, 0.17, 0.1), vec3(0.34, 0.44, 0.68), n.y * 0.5 + 0.5);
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
  vec4 s = uLight * vec4(p + n * 0.025, 1.0);
  vec3 q = s.xyz * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  float sum = 0.0;
  const float t = 1.4 / 2048.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) sum += texture(uShadow, vec3(q.xy + vec2(i, j) * t, q.z - 0.0006));
  }
  return sum / 9.0;
}
#endif
