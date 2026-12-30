// 0-3 view projection, 4-7 light projection, 8 eye and clock, 9 aspect, background clock, flash, 1 in the game,
// 10 muzzle, 19- bones as three rows each. 11-18: the viewer keeps shadow spheres there; the game keeps the
// floor shadow (11), speed lines, fade, hit and charge (12) and the camera basis of the sky (13-15).
uniform vec4 u[115];

#define VIEW_PROJECTION mat4(u[0], u[1], u[2], u[3])
#define LIGHT_PROJECTION mat4(u[4], u[5], u[6], u[7])

// The sun of the game stands behind the start, so that the faces the camera sees are lit.
#define KEY normalize(vec3(-0.45, 0.72, u[9].w > 0.5 ? -0.5 : 0.62))

vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }

// Neutral filmic curve: rolls off highlights and keeps the hues saturated.
vec3 tone(vec3 c) {
  float low = min(c.r, min(c.g, c.b));
  c -= low < 0.08 ? low - 6.25 * low * low : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  const float start = 0.76;
  if (peak > start) {
    float squeezed = 1.0 - (1.0 - start) * (1.0 - start) / (peak + 1.0 - 2.0 * start);
    c *= squeezed / peak;
    c = mix(c, vec3(squeezed), 1.0 - 1.0 / (0.15 * (peak - squeezed) + 1.0));
  }
  return pow(max(c, 0.0), vec3(1.0 / 2.2));
}

// Procedural studio: violet floor, bright horizon, two soft boxes.
vec3 environment(vec3 d, float rough) {
  vec3 c = mix(vec3(0.10, 0.04, 0.12), vec3(0.95, 0.55, 0.42), smoothstep(-0.45 - rough, 0.05 + rough, d.y));
  c = mix(c, vec3(0.12, 0.22, 0.62), smoothstep(0.08 - rough * 0.5, 0.55 + rough, d.y));
  c += vec3(3.4, 3.0, 2.4) * smoothstep(0.82 - rough, 0.96, dot(d, normalize(vec3(-0.5, 0.55, 0.65))));
  c += vec3(0.5, 1.5, 2.2) * smoothstep(0.80 - rough, 0.97, dot(d, normalize(vec3(0.85, 0.2, -0.4))));
  return c;
}
