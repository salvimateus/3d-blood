precision highp float;
precision highp int;
uniform mat4 u_viewProj;
uniform vec3 u_eye;
uniform float u_time;
uniform vec3 u_center;
uniform float u_radius;
uniform vec3 u_tint;
uniform float u_glow;
uniform vec4 u_balls[24];
uniform int u_ballCount;

const vec3 MOON = vec3(-0.36, 0.78, 0.51);

vec3 lampColor(int i) { return i == 1 ? vec3(0.45, 0.55, 0.8) : vec3(0.95, 0.55, 0.26); }
vec3 lampPosition(int i) { return i == 0 ? vec3(-9.5, 2.9, -5.6) : i == 1 ? vec3(1.6, 3.6, 2.5) : vec3(9.2, 2.9, -5.6); }

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

/** Warm lamps, a cool moon from the window and a soft ambient. */
vec3 lighting(vec3 p, vec3 n, float shadow) {
  vec3 light = mix(vec3(0.035, 0.032, 0.05), vec3(0.055, 0.065, 0.12), n.y * 0.5 + 0.5);
  light += vec3(0.30, 0.38, 0.62) * max(dot(n, MOON), 0.0) * 0.42 * shadow;
  for (int i = 0; i < 3; i++) {
    vec3 d = lampPosition(i) - p;
    float r2 = dot(d, d);
    light += lampColor(i) * max(dot(n, d * inversesqrt(r2)) * 0.8 + 0.2, 0.0) * 7.5 / (5.0 + r2) * mix(0.75, 1.0, shadow);
  }
  // The slime casts its own colored light when it glows.
  vec3 d = u_center - p;
  float r2 = dot(d, d);
  light += u_tint * max(dot(n, d * inversesqrt(r2 + 0.01)) * 0.6 + 0.4, 0.0) * (0.04 + u_glow * 0.35) * u_radius * 4.0 / (1.0 + r2);
  return light;
}

/** Contact darkening of the balls around a point: the slime and the nearest things. */
float contactShadow(vec3 p, vec3 n) {
  float open_ = 1.0;
  for (int i = 0; i < u_ballCount; i++) {
    vec3 d = u_balls[i].xyz - p;
    float r = u_balls[i].w;
    float l2 = dot(d, d);
    if (l2 > r * r * 12.0) continue;
    float facing = clamp(dot(n, d) * inversesqrt(l2 + 0.001) * 0.6 + 0.4, 0.0, 1.0);
    float strength = i == 0 ? 0.55 : 0.75;
    open_ *= 1.0 - strength * facing * min(r * r / max(l2, r * r * 0.55), 1.0);
  }
  return open_;
}

vec3 environment(vec3 d) {
  vec3 color = mix(vec3(0.09, 0.05, 0.05), vec3(0.09, 0.11, 0.24), smoothstep(-0.2, 0.7, d.y));
  color += vec3(1.3, 1.7, 2.8) * smoothstep(0.90, 0.985, dot(d, MOON));
  color += vec3(3.0, 1.7, 0.8) * smoothstep(0.88, 0.99, dot(d, normalize(vec3(-0.6, 0.35, -0.72))));
  color += vec3(2.2, 1.2, 0.6) * smoothstep(0.90, 0.99, dot(d, normalize(vec3(0.7, 0.3, -0.64))));
  color += vec3(0.5, 0.4, 0.55) * smoothstep(0.6, 0.95, dot(d, normalize(vec3(0.0, 0.5, 0.86))));
  return color;
}
