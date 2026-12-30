uniform sampler2D u_shadow;
uniform sampler2D u_caustic;
uniform vec4 u_bodies[14];
uniform int u_bodyCount;
uniform vec4 u_discs[2];

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float grain(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}

// Soft colored shadow and focused light of the jellies at a point of the floor plane.
void lightAt(vec2 ground, float spread, out vec3 through, out vec3 focus) {
  through = vec3(0.0);
  focus = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996;
    vec2 offset = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 12.0) * spread;
    vec2 uv = (ground + offset) / LIGHT_EXTENT * 0.5 + 0.5;
    through += texture(u_shadow, uv).rgb;
    focus += texture(u_caustic, uv).rgb;
  }
  through /= 12.0;
  focus /= 12.0;
}

float occlusion(vec3 p) {
  float open = 1.0;
  for (int i = 0; i < u_bodyCount; i++) {
    vec3 d = u_bodies[i].xyz - p;
    float r = u_bodies[i].w;
    float l = dot(d, d);
    open *= 1.0 - 0.42 * r * r / (r * r + l * 2.2) * smoothstep(1.6, 0.2, max(d.y - r, 0.0));
  }
  return open;
}

// A checked cloth on a wooden table.
vec3 tableColor(vec2 p) {
  vec2 cloth = abs(p);
  float edge = max(cloth.x, cloth.y);
  if (edge > TABLE_HALF + 0.15) {
    float ring = sin((p.x * 0.35 + grain(p * vec2(0.6, 2.5)) * 0.25) * 16.0);
    return mix(vec3(0.17, 0.07, 0.03), vec3(0.3, 0.14, 0.06), 0.5 + 0.18 * ring + 0.3 * grain(p * vec2(22.0, 1.5)));
  }
  vec2 stripes = smoothstep(-0.04, 0.04, sin(p * 6.2832 / 0.9));
  float check = 0.5 * (stripes.x + stripes.y);
  vec3 color = mix(CLOTH_LIGHT, CLOTH_DARK, check * 0.85);
  color *= 0.93 + 0.1 * grain(p * 55.0);
  float hem = smoothstep(0.02, 0.0, abs(edge - TABLE_HALF));
  return mix(color, vec3(0.98, 0.95, 0.9), hem);
}

vec3 shadeGround(vec3 p, vec3 albedo, vec3 normal) {
  vec3 through;
  vec3 focus;
  lightAt(groundPoint(p), 0.07, through, focus);
  float direct = max(dot(normal, LIGHT), 0.0);
  vec3 sky = mix(vec3(0.5, 0.36, 0.3), vec3(0.6, 0.66, 0.8), normal.y * 0.5 + 0.5);
  return albedo * (sky * 0.4 * occlusion(p) + vec3(0.82, 0.74, 0.62) * direct * through) + focus * (0.15 + albedo);
}
