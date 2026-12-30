#version 300 es
precision highp float;
precision highp sampler2DShadow;

in vec3 vWorld;
in vec3 vLocal;
in vec3 vNormal;
in vec3 vColor;
in vec4 vLight;
flat in int vMaterial;

uniform vec3 eye;
uniform sampler2DShadow shadowMap;
// Body positions and radii, for the soft darkening where the character stands.
uniform vec4 occluders[15];

out vec4 result;

const vec3 SUN = normalize(vec3(0.42, 0.30, 0.86));
const vec3 SUN_COLOR = vec3(1.0, 0.93, 0.82) * 2.6;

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

float shadow() {
  vec3 p = vLight.xyz / vLight.w * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  float texel = 1.0 / float(textureSize(shadowMap, 0).x);
  float turn = hash(gl_FragCoord.xy) * 6.2831853;
  float sum = 0.0;
  for (int i = 0; i < 16; i++) {
    float r = sqrt((float(i) + 0.5) / 16.0) * 7.0;
    float a = float(i) * 2.399963 + turn;
    sum += texture(shadowMap, vec3(p.xy + vec2(cos(a), sin(a)) * r * texel, p.z - 0.0015));
  }
  float edge = smoothstep(0.42, 0.5, max(abs(p.x - 0.5), abs(p.y - 0.5)));
  return mix(sum / 16.0, 1.0, edge);
}

float occlusion(vec3 p, vec3 n) {
  float open = 1.0;
  for (int i = 0; i < 15; i++) {
    vec3 d = occluders[i].xyz - p;
    float l2 = dot(d, d);
    float r = occluders[i].w;
    if (l2 < 1.0) open *= 1.0 - clamp(dot(n, d) / sqrt(l2), 0.0, 1.0) * clamp(r * r / l2, 0.0, 1.0) * 0.85;
  }
  return open;
}

// The room as seen in a reflection: bright windows around a pale ceiling and a warm floor.
vec3 room(vec3 r) {
  vec3 floorTone = vec3(0.16, 0.11, 0.08);
  vec3 wall = vec3(0.42, 0.45, 0.47);
  vec3 ceiling = vec3(0.75, 0.76, 0.78);
  vec3 c = mix(floorTone, wall, smoothstep(-0.25, 0.05, r.z));
  c = mix(c, ceiling, smoothstep(0.35, 0.8, r.z));
  float a = atan(r.y, r.x);
  float window = smoothstep(0.12, 0.2, r.z) * (1.0 - smoothstep(0.34, 0.42, r.z)) * smoothstep(0.1, 0.45, sin(a * 10.0));
  return c + vec3(1.5, 1.7, 2.0) * window;
}

vec3 tonemap(vec3 c) {
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(eye - vWorld);
  // The mesh colors are written as screen colors.
  vec3 albedo = pow(vColor, vec3(2.2));
  float rough = 0.45;
  float reflectance = 0.04;
  vec3 glow = vec3(0.0);

  if (vMaterial == 0) {
    rough = 0.28;
    albedo *= 0.97 + 0.03 * noise(vLocal.xz * 140.0 + vLocal.y * 90.0);
  } else if (vMaterial == 1) {
    rough = 0.38;
    reflectance = 0.06;
  } else if (vMaterial == 2) {
    rough = 0.5;
  } else if (vMaterial == 3) {
    float plank = floor(vWorld.y / 0.14);
    float along = vWorld.x + hash(vec2(plank, 7.0)) * 5.0;
    float board = floor(along / 1.8);
    float tone = hash(vec2(plank, board));
    float grain = noise(vec2(along * 3.0, vWorld.y * 90.0));
    float seam = smoothstep(0.0, 0.035, min(fract(vWorld.y / 0.14), 1.0 - fract(vWorld.y / 0.14)));
    albedo *= (0.82 + 0.34 * tone) * (0.9 + 0.2 * grain) * (0.55 + 0.45 * seam);
    rough = 0.36;
    // Court lines.
    float d = abs(length(vWorld.xy) - 8.2);
    float side = abs(max(abs(vWorld.x), abs(vWorld.y)) - 11.0);
    albedo = mix(albedo, vec3(0.6), max(1.0 - smoothstep(0.03, 0.045, d), 1.0 - smoothstep(0.035, 0.05, side)));
  } else if (vMaterial == 4) {
    float weave = noise(vWorld.xy * 190.0) * 0.6 + noise(vWorld.xy * 37.0) * 0.4;
    albedo *= 0.86 + 0.28 * weave;
    rough = 0.72;
  } else if (vMaterial == 5) {
    albedo *= 0.93 + 0.07 * noise(vec2(vWorld.x + vWorld.y, vWorld.z) * 30.0);
    rough = 0.85;
  } else if (vMaterial == 6) {
    albedo *= 0.85 + 0.3 * noise(vec2((vWorld.x + vWorld.y) * 4.0, vWorld.z * 60.0));
    rough = 0.35;
  } else if (vMaterial == 7) {
    glow = albedo * (1.7 + 0.25 * sin(vWorld.z * 1.5));
    float frame = step(0.04, fract((vWorld.x + vWorld.y) / 0.8)) * step(0.04, fract((vWorld.z - 3.6) / 1.0));
    glow *= 0.35 + 0.65 * frame;
    albedo = vec3(0.0);
  } else if (vMaterial == 8) {
    vec3 d = normalize(vLocal);
    float stripe = 1.0 - smoothstep(0.1, 0.13, abs(d.z));
    albedo = mix(albedo, vec3(0.86), stripe);
    rough = 0.3;
  }

  float nl = max(dot(n, SUN), 0.0);
  float lit = nl > 0.0 ? shadow() : 0.0;
  float ao = 1.0;
  if (vMaterial == 3 || vMaterial == 4) ao = occlusion(vWorld, n);
  // Sky from the windows above, bounce from the floor below, and a fill from the side.
  vec3 ambient = mix(vec3(0.22, 0.16, 0.12), vec3(0.46, 0.52, 0.60), n.z * 0.5 + 0.5);
  ambient += vec3(0.14, 0.16, 0.2) * max(dot(n, normalize(vec3(-0.7, -0.4, 0.3))), 0.0);
  vec3 h = normalize(SUN + v);
  float shine = 2.0 / (rough * rough * rough * rough + 0.001);
  float spec = pow(max(dot(n, h), 0.0), shine) * (shine + 2.0) / 25.0;
  float fresnel = reflectance + (1.0 - reflectance) * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 color = albedo * (ambient * ao + SUN_COLOR * nl * lit);
  color += SUN_COLOR * spec * fresnel * nl * lit;
  float gloss = 1.0 - rough;
  color += room(reflect(-v, n)) * fresnel * gloss * gloss * ao;
  // Rim light separates the figure from the wall.
  if (vMaterial <= 2) color += vec3(0.35, 0.45, 0.6) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * (0.5 + 0.5 * n.z) * 0.6;
  color += glow;
  float fog = 1.0 - exp(-max(length(eye - vWorld) - 7.0, 0.0) * 0.018);
  color = mix(color, vec3(0.30, 0.33, 0.36), fog);
  color = tonemap(color * 0.8);
  result = vec4(pow(color, vec3(1.0 / 2.2)), 1.0);
}
