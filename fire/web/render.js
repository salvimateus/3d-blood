// Draws the clearing, then the gas by marching rays through its atlas, then sparks, drops and glow.
const NOISE = `
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;
const LIGHTING = `
uniform vec3 uEye;
uniform vec4 uLightAt[4];
uniform vec3 uLightColour[4];
uniform samplerCube uShadowCube;
uniform float uTime;
vec3 skyColour(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.055, 0.085, 0.16), vec3(0.010, 0.018, 0.055), pow(up, 0.5));
  c += vec3(0.16, 0.075, 0.05) * pow(1.0 - min(up * 3.0, 1.0), 3.0) * smoothstep(-0.4, 0.8, -d.z);
  return c;
}
float shadowed(vec3 p) {
  vec3 to = p - uLightAt[0].xyz;
  float dist = length(to);
  float lit = 0.0;
  for (int k = 0; k < 4; k++) {
    vec3 o = (vec3(k & 1, (k >> 1) & 1, k >> 1) - 0.5) * 0.035;
    lit += texture(uShadowCube, to + o * dist).r * 30.0 > dist - 0.09 ? 0.25 : 0.0;
  }
  return lit;
}
// Sky light and the four lights that stand for the fire.
vec3 lit(vec3 p, vec3 n, vec3 albedo, float gloss) {
  vec3 view = normalize(uEye - p);
  vec3 c = albedo * mix(vec3(0.055, 0.065, 0.1), vec3(0.18, 0.28, 0.5), n.y * 0.5 + 0.5);
  c += albedo * vec3(0.22, 0.32, 0.52) * max(dot(n, normalize(vec3(0.35, 0.75, 0.55))), 0.0);
  for (int k = 0; k < 4; k++) {
    vec3 to = uLightAt[k].xyz - p;
    float d2 = dot(to, to);
    vec3 l = to / sqrt(d2 + 1e-4);
    float shade = k == 0 ? shadowed(p) : 1.0;
    // Far off, a tall flame is no longer a point: the light falls more slowly.
    vec3 e = uLightColour[k] * shade * (1.0 / (d2 + 0.55) + 0.022 / (1.0 + d2 * 0.012));
    c += albedo * e * max(dot(n, l) * 0.85 + 0.15, 0.0);
    c += e * gloss * pow(max(dot(n, normalize(l + view)), 0.0), 60.0) * 1.5;
  }
  return c;
}
vec3 fogged(vec3 c, vec3 p) {
  float d = length(p - uEye);
  return mix(c, skyColour(normalize(vec3(p.x - uEye.x, 2.0, p.z - uEye.z))) * 0.8, 1.0 - exp(-max(d - 9.0, 0.0) * 0.03));
}
`;

const PIECE_VS = `${HEAD}${NOISE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aA; // a, radius
layout(location = 4) in vec4 aB; // b, material
layout(location = 5) in vec4 aState; // temperature, gas, char, water
layout(location = 6) in vec4 aMore; // glow, sag or crack, cover, shape and seed
uniform mat4 uViewProj;
out vec3 vWorld, vNormal, vLocal;
out vec2 vUv;
flat out vec4 vState, vMore;
flat out int vMat;
void main() {
  int shape = int(aMore.w);
  int mat = int(aB.w + 0.5);
  vec3 axis = aB.xyz - aA.xyz;
  float len = max(length(axis), 1e-3);
  vec3 along = axis / len;
  vec3 side = normalize(cross(along, abs(along.y) > 0.95 ? vec3(1, 0, 0) : vec3(0, 1, 0)));
  vec3 other = cross(side, along);
  float r = aA.w;
  // Cloth is a thin sheet, a pane of glass too, and grass is drawn as blades.
  float flatness = mat == 4 ? 0.12 : (mat == 14 ? 0.07 : 1.0);
  float wide = mat == 4 ? r * 2.1 : r;
  vec3 local = vec3(aPos.x * wide, aPos.y * len, aPos.z * r * flatness);
  vec3 n = aNormal;
  if (shape == 2) local = vec3(aPos.x * r * 1.15, (aPos.y - 0.5) * r * 2.0 + len * 0.5, aPos.z * r * 1.15);
  if (mat == 21) local = aPos * len * vec3(0.55, 1.0, 0.55) * (0.4 + 0.6 * aState.y);
  vec3 p = aA.xyz + side * local.x + along * local.y + other * local.z;
  if (mat != 14 && aMore.y > 0.0) p.y -= aMore.y * sin(clamp(local.y / len, 0.0, 1.0) * 3.14159) * len * 0.5;
  if (mat == 4) p += other * sin(local.y * 9.0 + aMore.w * 30.0) * 0.012;
  vLocal = vec3(aPos.x, local.y, aPos.z);
  vNormal = mat == 21 ? vec3(n.x, 0.6, n.z) : side * n.x / max(wide, 0.01) * r + along * n.y + other * n.z / max(flatness, 0.2);
  vWorld = p;
  vUv = aUv;
  vState = aState;
  vMore = aMore;
  vMat = mat;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const PIECE_FS = `${HEAD}${NOISE}${LIGHTING}
in vec3 vWorld, vNormal, vLocal;
in vec2 vUv;
flat in vec4 vState, vMore;
flat in int vMat;
uniform sampler2D uBody;
out vec4 color;
vec3 glowColour(float T) {
  vec4 b = texture(uBody, vec2((T - 800.0) / 1600.0, 0.5));
  return b.rgb * smoothstep(750.0, 1500.0, T);
}
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 p = vWorld;
  float T = vState.x, gasLeft = vState.y, coal = vState.z, water = vState.w, glow = vMore.x;
  float fine = noise3(p * 46.0), mid = noise3(p * 13.0);
  float grain = noise3(vec3(vUv.x * 38.0, vLocal.y * 3.5, fract(vMore.w) * 40.0));
  vec3 albedo = vec3(0.3);
  float gloss = 0.05, charring = 0.0;
  bool cap = vUv.x > 1.5 && vUv.x < 3.5;
  if (vMat <= 1) {
    albedo = mix(vec3(0.075, 0.045, 0.025), vec3(0.22, 0.14, 0.075), grain * 0.7 + fine * 0.3);
    n = normalize(n + (grain - 0.5) * 0.9 * vec3(n.z, 0.0, -n.x));
    if (cap) albedo = mix(vec3(0.34, 0.22, 0.11), vec3(0.16, 0.09, 0.045), step(0.5, fract(length(vLocal.xz) * 6.0 + mid * 0.6)));
    charring = 1.0;
  } else if (vMat == 20) {
    albedo = mix(vec3(0.14, 0.085, 0.042), vec3(0.3, 0.2, 0.11), grain);
    charring = 1.0;
  } else if (vMat == 2) { albedo = vec3(0.012 + fine * 0.02); gloss = 0.3; charring = 1.0; }
  else if (vMat == 3 || vMat == 21) {
    albedo = mix(vec3(0.25, 0.17, 0.05), vec3(0.55, 0.42, 0.14), noise3(vec3(vUv.x * 90.0, vLocal.y * 5.0, mid))); charring = 1.0;
    if (vMat == 3 && vMore.w >= 7.0) {
      albedo *= 0.55 + 0.9 * noise3(p * vec3(14.0, 90.0, 90.0));
      // Two cords hold the bale.
      if (vUv.x < 1.0 && abs(fract(vUv.y * 2.0) - 0.5) < 0.035) albedo = vec3(0.09, 0.05, 0.02);
    }
  }
  else if (vMat == 4) { albedo = vec3(0.32, 0.075, 0.04) * (0.8 + 0.4 * step(0.5, fract(vUv.y * 3.0))); charring = 1.0; }
  else if (vMat == 5) {
    float wear = smoothstep(0.66, 0.8, noise3(p * 23.0) * 0.6 + noise3(p * 71.0) * 0.4);
    albedo = mix(vec3(0.42, 0.022, 0.012), vec3(0.16, 0.12, 0.1), wear);
    // A yellow label with a black flame on each face.
    if (vUv.x < 1.0 && abs(vLocal.x) < 0.55 && vUv.y > 0.22 && vUv.y < 0.56 && abs(vLocal.z) > 0.45) {
      vec2 q = vec2(vLocal.x / 0.55, (vUv.y - 0.39) / 0.17);
      albedo = abs(q.x) + abs(q.y) < 0.95 ? vec3(0.02) : vec3(0.62, 0.45, 0.03);
      if (length(q * vec2(2.3, 1.7) + vec2(sin(q.y * 7.0) * 0.12, 0.2)) < 0.65) albedo = vec3(0.7, 0.3, 0.02);
    }
    gloss = 0.7 - wear * 0.5;
    if (vUv.x > 7.0) { albedo = vec3(0.015); gloss = 0.3; } else if (vUv.x > 4.0) { albedo *= 0.8; }
  }
  else if (vMat == 6) {
    float wear = smoothstep(0.6, 0.74, noise3(p * 19.0) * 0.55 + noise3(p * 57.0) * 0.45);
    float rust = smoothstep(0.55, 0.75, noise3(p * 9.0 + 5.0)) * (1.0 - smoothstep(0.1, 0.35, vUv.y));
    albedo = mix(vec3(0.07, 0.17, 0.3), vec3(0.32, 0.33, 0.34), wear);
    albedo = mix(albedo, vec3(0.2, 0.07, 0.02), max(rust, wear * step(0.62, noise3(p * 33.0))));
    if (vUv.y > 0.42 && vUv.y < 0.5 && vUv.x < 1.0) albedo = mix(vec3(0.7), albedo, wear);
    gloss = 0.8 - wear * 0.3;
    if (vUv.x > 7.0) { albedo = vec3(0.05, 0.11, 0.2) * (0.7 + wear); } else if (vUv.x > 4.0) { albedo = vec3(0.55, 0.36, 0.08); gloss = 1.2; }
  }
  else if (vMat == 7) { albedo = vec3(0.022) + fine * 0.03; charring = 1.0; }
  else if (vMat == 8) { albedo = fract(vUv.y * 2.0 + 0.1) < 0.4 ? vec3(0.5, 0.45, 0.05) : vec3(0.05, 0.12, 0.45); gloss = 0.3; }
  else if (vMat == 9) {
    // Tread blocks round the outside, plain rubber on the sides.
    float radius = length(vLocal.xz);
    float tread = step(0.35, fract(vUv.x * 44.0 + abs(vUv.y - 0.5) * 3.0)) * step(0.12, abs(vUv.y - 0.5));
    albedo = vec3(0.016) + 0.006 * fine + step(0.96, radius) * tread * 0.022;
    albedo += step(abs(radius - 0.83), 0.025) * 0.02;
    gloss = 0.22; charring = 1.0;
  }
  else if (vMat == 10) { albedo = vec3(0.3, 0.22, 0.11) * (0.6 + 0.6 * step(0.5, fract(vUv.x * 5.0 + vLocal.y * 14.0))); charring = 1.0; }
  else if (vMat == 11) { albedo = vec3(0.03, 0.19, 0.11); gloss = 0.7; }
  else if (vMat == 12) { albedo = mix(vec3(0.09, 0.09, 0.095), vec3(0.24, 0.22, 0.2), mid * 0.7 + fine * 0.3); gloss = 0.08 + water * 0.5; }
  else if (vMat == 13) { albedo = vec3(0.12, 0.125, 0.14); gloss = 1.1; }
  else if (vMat == 15) { albedo = mix(vec3(0.5, 0.2, 0.08), vec3(0.06, 0.28, 0.2), smoothstep(0.55, 0.75, mid)); gloss = 1.0; }
  else if (vMat == 16) { albedo = vec3(0.07, 0.16, 0.6) * (0.7 + fine); gloss = 0.5; }
  else if (vMat == 17) { albedo = vec3(0.75, 0.4, 0.22) * (0.7 + fine * 0.6); gloss = 0.5; }
  else if (vMat == 19) { albedo = vec3(0.34, 0.25, 0.13) * (0.7 + fine * 0.7); }

  // Cracks of charred wood: small blocks that run with the grain.
  float around = vUv.x * 29.0 + (noise3(p * 47.0) - 0.5) * 1.5 + (noise3(p * 17.0) - 0.5) * 1.8;
  float row = floor(around);
  float lengthwise = vLocal.y * (34.0 + 30.0 * hash13(vec3(row, 5.0, 1.0))) + hash13(vec3(row, floor(vMore.w * 97.0), 1.0)) * 3.0 + (noise3(p * 41.0 + 9.0) - 0.5) * 1.7;
  float edge = min(min(fract(around), 1.0 - fract(around)), min(fract(lengthwise), 1.0 - fract(lengthwise)) * 1.25);
  bool timber = (vMat <= 1 || vMat == 20) && !cap;
  // What burnt turns black and cracks; glowing cracks show the heat beneath.
  float burnt = charring * clamp((1.0 - gasLeft) * 2.2 + smoothstep(520.0, 700.0, T) * 0.7, 0.0, 1.0);
  float crackle = abs(noise3(p * 17.0 + fract(vMore.w) * 9.0) - 0.5) * 2.0;
  float crack = timber ? 1.0 - smoothstep(0.03, 0.15, edge + (noise3(p * 63.0) - 0.5) * 0.12) : 1.0 - smoothstep(0.04, 0.22, crackle);
  albedo = mix(albedo, vec3(0.008, 0.007, 0.006) + 0.012 * fine, burnt);
  float ash = charring * smoothstep(0.55, 0.95, 1.0 - coal) * smoothstep(0.35, 0.7, mid);
  albedo = mix(albedo, vec3(0.23, 0.22, 0.2), ash);
  if (timber) {
    albedo *= 1.0 - crack * burnt * 0.8;
    // White-gray ash gathers on the edges of the blocks.
    float flake = burnt * (1.0 - smoothstep(0.1, 0.3, edge)) * (1.0 - crack) * smoothstep(0.6, 0.8, noise3(p * 7.0 + 4.0));
    albedo = mix(albedo, vec3(0.22, 0.21, 0.2), flake);
    gloss = mix(gloss, 0.04, burnt);
    n = normalize(n + (vec3(hash13(vec3(row, floor(lengthwise), 2.0)), hash13(vec3(row, floor(lengthwise), 3.0)), hash13(vec3(row, floor(lengthwise), 4.0))) - 0.5) * 0.7 * burnt);
  }
  gloss = mix(gloss, 0.25, burnt * (1.0 - ash));
  if (burnt > 0.3) n = normalize(n + (vec3(noise3(p * 30.0), noise3(p * 30.0 + 7.0), noise3(p * 30.0 + 13.0)) - 0.5) * 1.1);
  // Water darkens and shines.
  albedo *= mix(1.0, 0.45, water);
  gloss = mix(gloss, 1.0, water);
  if (vMore.z > 0.05) { float k = smoothstep(0.7 - vMore.z, 1.0 - vMore.z * 0.5, mid); albedo = mix(albedo, vMat < 100 ? vec3(0.55, 0.57, 0.6) : albedo, k); }
  vec3 c = lit(p, n, albedo, gloss);
  if (vMat == 18) {
    // Clear ice: what is behind shows bent, bubbles and cracks inside catch the light.
    vec3 view = normalize(uEye - p);
    vec3 bumpy = normalize(n + (vec3(noise3(p * 16.0), noise3(p * 16.0 + 7.0), noise3(p * 16.0 + 13.0)) - 0.5) * 0.45);
    float rim = pow(1.0 - abs(dot(view, bumpy)), 2.5);
    vec3 through = refract(-view, bumpy, 0.76);
    float bubbles = 0.0;
    for (int k = 1; k <= 4; k++) {
      vec3 q = (p + through * float(k) * 0.035) * 55.0;
      vec3 cell = floor(q);
      float there = step(0.86, hash13(cell));
      bubbles += there * (1.0 - smoothstep(0.12, 0.3, length(fract(q) - 0.5))) * (1.1 - 0.2 * float(k));
    }
    float veins = 1.0 - smoothstep(0.0, 0.03, abs(noise3((p + through * 0.07) * 13.0) - 0.5));
    c = lit(p, bumpy, vec3(0.05, 0.09, 0.11), 2.5) + skyColour(reflect(-view, bumpy)) * (0.4 + 2.0 * rim)
      + (bubbles * 0.3 + veins * 0.09) * (uLightColour[0] * 0.12 + vec3(0.25, 0.35, 0.45)) + rim * vec3(0.12, 0.2, 0.28);
  }
  if (vMat == 14) {
    vec3 r = reflect(-normalize(uEye - p), n);
    c = skyColour(r) * 1.5 + lit(p, n, vec3(0.02), 2.0);
    if (vMore.y > 0.5) c += vec3(0.25) * (1.0 - smoothstep(0.0, 0.015, abs(noise3(p * 8.0) - 0.5)));
  }
  // Light of its own: cracks of the glowing char, and the colour of hot matter.
  if (charring > 0.0) {
    // The glow lives deep in the cracks, more on the side that faces the heart of the fire.
    float inward = smoothstep(-0.2, 0.8, dot(n, normalize(vec3(-p.x, 0.55 - p.y, -p.z) + 1e-4)));
    float patches = smoothstep(0.4, 0.75, noise3(p * 6.0 + vec3(0.0, uTime * 0.3, 0.0)));
    float deep = timber ? (1.0 - smoothstep(0.0, 0.11, edge)) * smoothstep(0.3, 0.6, noise3(p * 19.0)) : crack;
    float live = max(glow, smoothstep(750.0, 1150.0, T) * 0.5);
    c += mix(vec3(0.5, 0.035, 0.0), vec3(1.0, 0.27, 0.02), patches) * live * burnt * (deep * (0.35 + 1.1 * patches) + patches * inward * 0.1) * (0.25 + inward) * 1.5;
  } else {
    c += glowColour(max(T, 1100.0)) * glow * (crack * 2.4 + smoothstep(0.45, 0.75, noise3(p * 7.0 + vec3(0.0, uTime * 0.35, 0.0))) * 0.7) * 1.4;
    c += glowColour(T) * (vMat == 13 || vMat == 15 ? 3.0 : 0.8);
  }
  float alpha = vMat == 14 ? 0.35 : vMat == 18 ? 0.62 : 1.0;
  color = vec4(fogged(c, p), alpha);
}`;

const DECOR_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aPlace;
layout(location = 4) in vec2 aTurn;
uniform mat4 uViewProj;
uniform float uTime, uWindX;
out vec3 vWorld, vNormal;
out vec2 vUv;
flat out float vTint;
void main() {
  float c = cos(aTurn.x), s = sin(aTurn.x);
  mat3 turn = mat3(c, 0, -s, 0, 1, 0, s, 0, c);
  vec3 p = turn * aPos * aPlace.w;
  p.x += (sin(uTime * 1.4 + aPlace.x * 2.0 + aPlace.z) * 0.015 + uWindX * 0.02) * aPos.y * aPos.y * aPlace.w;
  p += aPlace.xyz;
  vWorld = p;
  vNormal = turn * aNormal;
  vUv = aUv;
  vTint = aTurn.y;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
const DECOR_FS = `${HEAD}${NOISE}${LIGHTING}
in vec3 vWorld, vNormal;
in vec2 vUv;
flat in float vTint;
out vec4 color;
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  float fine = noise3(vWorld * 11.0);
  vec3 albedo = vUv.x > 5.5 ? mix(vec3(0.02, 0.05, 0.012), vec3(0.16, 0.17, 0.05), vUv.y) * (0.6 + vTint)
    : vUv.x > 4.5 ? mix(vec3(0.007, 0.024, 0.018), vec3(0.03, 0.056, 0.028), vTint) * (0.4 + 1.3 * fine) : vec3(0.06, 0.035, 0.02);
  vec3 c = lit(vWorld, n, albedo, 0.0);
  // Trunks and needles that face the fire catch its moving light.
  for (int k = 0; k < 2; k++) {
    vec3 to = uLightAt[k].xyz + vec3(0.0, 1.0, 0.0) - vWorld;
    float facing = max(dot(normalize(vec3(n.x, n.y * 0.4, n.z)), normalize(to)), 0.0);
    c += (albedo * 0.9 + 0.002) * uLightColour[k] * facing / (1.0 + dot(to, to) * 0.022);
  }
  color = vec4(fogged(c, vWorld), 1.0);
}`;

const GROUND_VS = `${HEAD}
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vec2 c = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1) * 2.0 - 1.0;
  vWorld = vec3(c.x * 60.0, 0.0, c.y * 60.0);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;
const groundShader = (G) => `${HEAD}${G}${NOISE}${LIGHTING}
in vec3 vWorld;
uniform sampler2D uGround, uS;
out vec4 color;
void main() {
  vec3 p = vWorld;
  float big = noise3(p * 0.55), mid = noise3(p * 3.1), fine = noise3(p * 17.0), grit = noise3(p * 61.0);
  vec3 soil = mix(vec3(0.055, 0.036, 0.022), vec3(0.14, 0.095, 0.052), mid) * (0.6 + 0.8 * fine);
  vec3 grass = mix(vec3(0.022, 0.045, 0.012), vec3(0.09, 0.095, 0.03), fine) * (0.7 + 0.6 * grit);
  float r = length(p.xz);
  vec3 albedo = mix(soil, grass, smoothstep(2.4, 4.0, r + (big - 0.5) * 3.0 + (mid - 0.5)));
  float ash = 1.0 - smoothstep(0.55, 1.05, r + (mid - 0.5) * 0.5);
  albedo = mix(albedo, mix(vec3(0.012), vec3(0.2, 0.19, 0.17), smoothstep(0.55, 0.8, fine)), ash);
  vec3 n = normalize(vec3((noise3(p * 8.0 + 3.0) - 0.5) * 0.7 + (grit - 0.5) * 0.5, 1.0, (noise3(p * 8.0 + 9.0) - 0.5) * 0.7));
  vec4 map = max(abs(p.x), abs(p.z)) < 7.0 ? texture(uGround, p.xz / 14.0 + 0.5) : vec4(0.0);
  float wet = smoothstep(0.02, 0.5, map.r + (fine - 0.5) * 0.15 * step(0.01, map.r));
  float oil = smoothstep(0.03, 0.3, map.g + (mid - 0.5) * 0.12 * step(0.01, map.g));
  albedo *= mix(1.0, 0.4, wet);
  albedo = mix(albedo, vec3(0.035, 0.022, 0.006), oil);
  float gloss = max(wet * 0.8, oil * 1.4);
  if (gloss > 0.5) n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.85));
  vec3 c = lit(p, n, albedo, gloss);
  float puddle = smoothstep(0.35, 0.9, map.r);
  vec3 view = normalize(uEye - p);
  if (puddle > 0.0) c = mix(c, skyColour(reflect(-view, n)) * 2.0 + lit(p, n, albedo * 0.3, 2.0), puddle * 0.6);
  // Foam or sand that was thrown here.
  float cover = smoothstep(0.05, 0.5, map.b + (grit - 0.5) * 0.2 * step(0.01, map.b));
  c = mix(c, lit(p, n, mix(vec3(0.5, 0.4, 0.22), vec3(0.75, 0.77, 0.8), smoothstep(0.3, 0.7, noise3(p * 25.0))), 0.1), cover);
  c += vec3(1.2, 0.35, 0.04) * map.a * smoothstep(0.4, 0.8, noise3(p * 9.0 + vec3(0.0, uTime * 3.0, 0.0))) * 0.8;
  // The pond.
  float pond = length((p.xz - vec2(-4.6, 2.2)) / vec2(1.9, 1.5)) + (mid - 0.5) * 0.12;
  if (pond < 1.0) {
    // Small waves of three sizes, as on the water of the valley.
    vec2 slope = vec2(0.0);
    for (int k = 0; k < 3; k++) {
      float size = 2.2 * pow(2.3, float(k));
      vec3 q = vec3(p.x * size, uTime * (0.5 + 0.3 * float(k)), p.z * size);
      slope += vec2(noise3(q + vec3(0.1, 0.0, 0.0)) - noise3(q - vec3(0.1, 0.0, 0.0)), noise3(q + vec3(0.0, 0.0, 0.1)) - noise3(q - vec3(0.0, 0.0, 0.1))) * (0.22 / (1.0 + float(k)));
    }
    vec3 wave = normalize(vec3(slope.x, 1.0, slope.y));
    vec3 mirror = reflect(-view, wave);
    mirror.y = abs(mirror.y) + 0.001;
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(view, wave), 0.0), 4.0);
    vec3 sky = skyColour(mirror) * 1.5;
    // The trees round the clearing stand in the water as dark teeth.
    float around_ = atan(mirror.z, mirror.x);
    float teeth = abs(fract(around_ * 23.0 + noise3(vec3(around_ * 11.0, 0.0, 0.0))) - 0.5) * 2.0;
    sky = mix(sky, vec3(0.006, 0.012, 0.012) + uLightColour[0] * 0.002, smoothstep(0.02, -0.02, mirror.y - 0.34 - 0.2 * (1.0 - teeth)));
    // The fire itself, seen along the reflected ray through the gas.
    vec3 fire = vec3(0.0);
    for (int k = 0; k < 48; k++) {
      float t = 1.2 + (float(k) + hash13(p * 91.0)) * 0.13;
      vec3 at = p + mirror * t;
      vec3 cell = (at - vec3(-3.2, 0.0, -3.2)) / CELL;
      if (outside(cell) || cell.y < 0.0) continue;
      float T = sampleGrid(uS, cell).r;
      float hot = smoothstep(950.0, 1500.0, T);
      fire += mix(vec3(1.0, 0.2, 0.01), vec3(1.0, 0.65, 0.2), smoothstep(1200.0, 1700.0, T)) * hot * 1.3;
    }
    vec3 deep = vec3(0.002, 0.007, 0.009);
    vec3 water = mix(deep, sky, fresnel) + fire * (0.25 + 0.75 * fresnel) + lit(p, wave, vec3(0.002, 0.006, 0.007), 3.0);
    c = mix(water, c * 0.45, smoothstep(0.9, 1.0, pond));
  }
  color = vec4(fogged(c, p), 1.0);
}`;

const SKY_FS = `${HEAD}${NOISE}${LIGHTING}
in vec2 vUv;
uniform vec3 uRight, uUp, uForward;
uniform vec2 uTan;
out vec4 color;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  vec3 d = normalize(uForward + uRight * q.x * uTan.x + uUp * q.y * uTan.y);
  vec3 c = skyColour(d);
  float star = step(0.9975, hash13(floor(d * 420.0)));
  c += star * vec3(0.5, 0.55, 0.65) * smoothstep(0.08, 0.3, d.y) * hash13(floor(d * 420.0) + 3.0);
  // Forest against the sky.
  float a = atan(d.z, d.x);
  for (int k = 0; k < 2; k++) {
    float n = noise3(vec3(a * (19.0 + float(k) * 13.0), float(k) * 7.0, 0.0));
    float spike = abs(fract(a * (31.0 + float(k) * 17.0) + n) - 0.5) * 2.0;
    float h = (k == 0 ? 0.13 : 0.07) + 0.05 * noise3(vec3(a * 4.0, float(k), 2.0)) + 0.045 * (1.0 - spike) * n;
    c = mix(c, mix(vec3(0.014, 0.026, 0.045), vec3(0.004, 0.008, 0.012), float(k)), smoothstep(h + 0.002, h - 0.002, d.y));
  }
  color = vec4(c, 1.0);
}`;

const SHADOW_FS = `${HEAD}
in vec3 vWorld;
uniform vec3 uFrom;
out vec4 color;
void main() { color = vec4(length(vWorld - uFrom) / 30.0); }`;

const volumeShader = (G) => `${HEAD}${G}${NOISE}
in vec2 vUv;
uniform sampler2D uS, uQ, uC, uV, uDepth, uBlue;
uniform vec3 uEye, uRight, uUp, uForward;
uniform vec2 uTan, uNearFar;
uniform vec4 uLightAt[4];
uniform vec3 uLightColour[4];
uniform float uTime, uTurn;
uniform int uSteps;
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 bend;
const vec3 LOW = vec3(-3.2, 0.0, -3.2), HIGH = vec3(3.2, 9.6, 3.2);
// Detail that moves with the flow: two copies carried for a short while, cross-faded.
float carried(vec3 at, vec3 v) {
  float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    float clock = uTime * 3.5 + float(k) * 0.5;
    float age = fract(clock);
    vec3 q = (at - v * (age - 0.5) / 3.5) * vec3(15.0, 8.0, 15.0) - vec3(0.0, uTime * 7.0, 0.0) + floor(clock) * 17.3 + float(k) * 41.0;
    float n = noise3(q) * 0.65 + noise3(q * 2.3) * 0.35;
    sum += n * (1.0 - abs(age * 2.0 - 1.0));
  }
  return sum;
}
void main() {
  color = vec4(0.0); bend = vec4(0.0);
  vec2 q = vUv * 2.0 - 1.0;
  vec3 ray = uForward + uRight * q.x * uTan.x + uUp * q.y * uTan.y;
  float len = length(ray);
  vec3 d = ray / len;
  vec3 a = (LOW - uEye) / d, b = (HIGH - uEye) / d;
  vec3 first = min(a, b), last = max(a, b);
  float from = max(max(first.x, first.y), max(first.z, 0.05)), to = min(last.x, min(last.y, last.z));
  float z = texture(uDepth, vUv).r * 2.0 - 1.0;
  float wall = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x)) * len;
  to = min(to, wall);
  if (to <= from) return;
  float fine = CELL * 96.0 / float(uSteps);
  float noise = fract(texelFetch(uBlue, ivec2(gl_FragCoord.xy) & 63, 0).r + uTurn);
  float t = from + fine * 3.0 * noise;
  float clear = 1.0, heat = 0.0, stride = fine * 3.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < 700 && t < to && clear > 0.015; i++) {
    vec3 at = uEye + d * t;
    vec3 p = (at - LOW) / CELL;
    vec4 s = sampleGrid(uS, p);
    // Cold empty air is crossed in long strides.
    if (s.r < 520.0 && s.a < 0.015) {
      heat += max(s.r - 330.0, 0.0) * fine * 3.0;
      stride = fine * 3.0;
      t += stride;
      continue;
    }
    if (stride > fine) { t -= stride - fine; stride = fine; continue; }
    // The flame is thinner than a cell: the place of the sample is bent, and finer noise cuts it.
    vec3 wq = at * vec3(8.0, 5.0, 8.0) - vec3(0.0, uTime * 8.0, 0.0);
    vec3 warp = vec3(noise3(wq), noise3(wq + 31.0), noise3(wq + 57.0)) - 0.5;
    vec3 pw = p + warp * vec3(3.6, 2.4, 3.6);
    vec4 w = sampleGrid(uS, pw);
    vec4 k = sampleGrid(uQ, pw);
    float T = w.r, smoke = s.a, vapour = k.r, burning = k.g;
    heat += max(s.r - 330.0, 0.0) * fine;
    float detail = T > 700.0 ? carried(at, sampleGrid(uV, p).xyz) : 0.5;
    // A narrow band of temperature shines: sheets and tongues with a sharp edge.
    float Te = T + (detail - 0.5) * 1100.0;
    float flame = smoothstep(1080.0, 1220.0, Te) * (0.2 + 0.8 * clamp(burning * 9.0, 0.0, 1.0));
    float base = 1.0 - smoothstep(0.25, 1.5, at.y);
    float g = clamp((Te - 1150.0) / 750.0 + base * 0.25, 0.0, 1.0);
    vec3 fire = mix(vec3(0.55, 0.035, 0.004), vec3(1.0, 0.24, 0.012), smoothstep(0.0, 0.3, g));
    fire = mix(fire, vec3(1.0, 0.58, 0.09), smoothstep(0.3, 0.65, g));
    fire = mix(fire, vec3(1.0, 0.86, 0.46), smoothstep(0.65, 1.0, g));
    fire *= 0.45 + 2.3 * g * g + 0.7 * base * g;
    vec4 tint = sampleGrid(uC, pw);
    float coloured = clamp(dot(tint.rgb, vec3(0.6)), 0.0, 1.0);
    fire = mix(fire, tint.rgb * (1.0 + 2.0 * g), coloured * 0.9);
    vec3 emission = fire * flame * 12.0;
    float soot = max(smoke - 0.02, 0.0) * (1.0 - flame);
    float thickness = soot * 2.4 + vapour * 3.6 + tint.a * 1.2;
    float taken = 1.0 - exp(-thickness * stride);
    vec3 scattered = vec3(0.0);
    if (thickness > 0.02) {
      vec3 albedo = (vec3(0.11) * soot + vec3(0.9) * vapour + vec3(0.6) * tint.a) / max(soot + vapour + tint.a, 1e-4);
      float white = vapour / max(soot + vapour + tint.a, 1e-4);
      vec3 in_ = vec3(0.04, 0.055, 0.1) + vec3(0.42, 0.45, 0.5) * white;
      for (int l = 0; l < 4; l++) {
        vec3 toward = uLightAt[l].xyz - at;
        float d2 = dot(toward, toward);
        float shade = 1.0;
        if (l == 0) {
          // The smoke between here and the flame.
          float thick = 0.0;
          for (int m = 1; m <= 4; m++) thick += sampleGrid(uS, (at + toward * (float(m) * 0.18) - LOW) / CELL).a;
          shade = exp(-thick * 0.8);
        }
        in_ += uLightColour[l] * shade / (d2 * 0.6 + 0.7) * 0.7;
      }
      scattered = albedo * in_ + vec3(0.1, 0.11, 0.125) * white;
    }
    light += clear * (scattered * taken + emission * stride);
    clear *= (1.0 - taken) * exp(-flame * stride * 2.2);
    t += stride;
  }
  color = vec4(light, 1.0 - clear);
  float shimmer = clamp(heat / 500.0, 0.0, 1.0);
  vec3 at = uEye + d * min(to, from + 2.0);
  bend = vec4(vec2(noise3(at * 7.0 - vec3(0.0, uTime * 5.0, 0.0)), noise3(at * 7.0 + 5.0 - vec3(0.0, uTime * 6.0, 0.0))) - 0.5, 0.0, 0.0) * shimmer * 0.012;
}`;

// Mixes each frame of the march with the ones before, which hides its grain.
const BLEND_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uVolume, uHistory;
uniform float uKeep;
out vec4 color;
void main() { color = mix(texture(uVolume, vUv), texture(uHistory, vUv), uKeep); }`;

const COMPOSITE_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uScene, uVolume, uBend;
out vec4 color;
void main() {
  vec4 v = texture(uVolume, vUv);
  vec2 bend = texture(uBend, vUv).rg;
  vec3 scene = texture(uScene, vUv + bend).rgb;
  color = vec4(scene * (1.0 - v.a) + v.rgb, 1.0);
}`;

const SPARK_VS = `${HEAD}
layout(location = 0) in vec4 aPlace;
layout(location = 1) in vec4 aMove;
uniform mat4 uViewProj;
uniform vec3 uEye;
out vec2 vQuad;
out vec3 vWorld;
flat out float vKind, vLife;
void main() {
  // Vertices in the order of a strip; drops and dust use the first four.
  int id = min(gl_VertexID, 3);
  vec2 corner = vec2((id & 1) == 1 ? 1.0 : -1.0, id >= 2 ? 1.0 : -1.0);
  vKind = floor(aMove.w);
  vLife = fract(aMove.w);
  vec3 view = normalize(uEye - aPlace.xyz);
  float size = aPlace.w * (vKind == 2.0 ? 1.2 : 1.0);
  if (vKind >= 5.0) {
    // A strip that follows where the ember was a moment ago, bending as it did.
    float back = float(gl_VertexID / 2) * 0.011;
    float side = float(gl_VertexID & 1) * 2.0 - 1.0;
    float seed = fract(aPlace.w * 7919.0);
    vec3 bent = vec3(sin(seed * 40.0 + back * 60.0) - sin(seed * 40.0), 0.0, cos(seed * 23.0 + back * 47.0) - cos(seed * 23.0)) * 0.012;
    vec3 at = aPlace.xyz - aMove.xyz * back + bent;
    float thin = aPlace.w * 0.75 * (1.0 - float(gl_VertexID / 2) * 0.22);
    vWorld = at + normalize(cross(aMove.xyz + vec3(0.0, 0.01, 0.0), view)) * side * thin;
    vQuad = vec2(side * 0.7, float(gl_VertexID / 2) * 0.22);
    gl_Position = uViewProj * vec4(vWorld, 1.0);
    return;
  }
  vec3 across = normalize(cross(vec3(0, 1, 0), view)) * size;
  vec3 along = cross(view, normalize(across)) * size;
  vec3 motion = aMove.xyz - view * dot(aMove.xyz, view);
  float speed = length(motion);
  if (speed > 0.25 && vKind != 2.0) {
    vec3 dir = motion / speed;
    along = dir * (size + speed * (vKind >= 5.0 ? 0.028 : 0.014));
    across = normalize(cross(dir, view)) * size * (vKind >= 5.0 ? 0.8 : 0.7);
  }
  vWorld = aPlace.xyz + across * corner.x + along * corner.y;
  vQuad = corner;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;
const SPARK_FS = `${HEAD}${LIGHTING}
in vec2 vQuad;
in vec3 vWorld;
flat in float vKind, vLife;
uniform sampler2D uDepth;
uniform vec2 uScreen;
out vec4 color;
void main() {
  float r = dot(vQuad, vQuad);
  if (r > 1.0 || gl_FragCoord.z > texture(uDepth, gl_FragCoord.xy / uScreen).r && !(vKind == 4.0 && vLife == 0.5)) discard;
  float a = 1.0 - r;
  if (vKind >= 5.0) {
    int tint = int(vKind) - 5;
    vec3 c = tint == 1 ? vec3(0.2, 1.0, 0.35) : tint == 2 ? vec3(0.25, 0.45, 1.0) : tint == 3 ? vec3(1.0, 0.6, 0.12) : mix(vec3(0.6, 0.05, 0.0), vec3(1.0, 0.38, 0.04), vLife);
    color = vec4(c * a * (1.5 + 5.0 * vLife), 0.0);
    return;
  }
  if (vKind == 4.0 && vLife == 0.5) {
    float ring = smoothstep(0.45, 0.72, r) * (1.0 - smoothstep(0.82, 1.0, r)) + (1.0 - smoothstep(0.0, 0.1, r));
    color = vec4(vec3(0.55, 0.8, 1.0) * ring * 0.5, ring * 0.35);
    return;
  }
  if (vKind == 4.0) { color = vec4(vec3(3.0, 0.9, 0.1) * a, a * 0.5); return; }
  vec3 albedo = vKind == 3.0 ? vec3(0.4, 0.3, 0.17) : vKind == 2.0 ? vec3(0.75, 0.78, 0.82) : vec3(0.55, 0.6, 0.65);
  vec3 c = lit(vWorld, normalize(uEye - vWorld), albedo, vKind < 2.0 ? 0.8 : 0.0) + (vKind < 2.0 ? vec3(0.07, 0.08, 0.1) : vec3(0.0));
  a *= vKind == 2.0 ? 0.7 : vKind == 3.0 ? 0.85 : 0.3;
  color = vec4(c * a, a);
}`;

const BLOOM_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uKeep;
out vec4 color;
void main() {
  vec3 c = vec3(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec3 s = texture(uSource, vUv + vec2(i, j) * uStep).rgb;
    c += s * (i == 0 ? 0.5 : 0.25) * (j == 0 ? 0.5 : 0.25);
  }
  if (uKeep > 0.0) c *= smoothstep(uKeep, uKeep * 3.0, max(c.r, max(c.g, c.b)));
  color = vec4(c, 1.0);
}`;
const POST_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uScene, uGlow1, uGlow2, uGlow3, uGlow4;
out vec4 color;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  c += (texture(uGlow1, vUv).rgb * 0.10 + texture(uGlow2, vUv).rgb * 0.09 + texture(uGlow3, vUv).rgb * 0.08 + texture(uGlow4, vUv).rgb * 0.08);
  c *= 1.15;
  // Filmic curve that keeps the hue of the flames.
  float peak = max(c.r, max(c.g, c.b));
  vec3 byPeak = c / max(peak, 1e-4) * ((peak * (2.51 * peak + 0.03)) / (peak * (2.43 * peak + 0.59) + 0.14));
  vec3 byChannel = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = clamp(mix(byChannel, byPeak, 0.35), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.45;
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(c, 1.0);
}`;

function createRenderer(gl, wasm, gas, quality) {
  const compile = (vs, fs) => glProgram(gl, vs, fs);
  const UNITS = { uScene: 0, uVolume: 1, uBend: 2, uDepth: 3, uBody: 4, uGround: 5, uShadowCube: 6, uS: 7, uQ: 8, uC: 9, uSource: 10, uGlow1: 11, uGlow2: 12, uGlow3: 13, uGlow4: 14, uV: 15, uBlue: 16, uHistory: 17 };
  const programs = {
    piece: compile(PIECE_VS, PIECE_FS), decor: compile(DECOR_VS, DECOR_FS), ground: compile(GROUND_VS, groundShader(gridGlsl(gas.grid))), sky: compile(FULL_VS.replace('0.0, 1.0);', '0.99999, 1.0);'), SKY_FS),
    shadowPiece: compile(PIECE_VS, SHADOW_FS), shadowDecor: compile(DECOR_VS, SHADOW_FS),
    volume: compile(FULL_VS, volumeShader(gridGlsl(gas.grid))), blend: compile(FULL_VS, BLEND_FS), composite: compile(FULL_VS, COMPOSITE_FS), sparks: compile(SPARK_VS, SPARK_FS),
    bloom: compile(FULL_VS, BLOOM_FS), post: compile(FULL_VS, POST_FS),
  };
  for (const p of Object.values(programs)) {
    gl.useProgram(p.program);
    for (const [name, unit] of Object.entries(UNITS)) gl.uniform1i(p.at(name), unit);
  }

  function mesh(id) {
    const counts = lend(wasm, 2, Uint32Array);
    const handle = wasm.fire_mesh(id, ...counts.args);
    const [floats, count] = counts.view;
    const verts = lend(wasm, Math.max(floats, 1));
    const indices = lend(wasm, Math.max(count, 1), Uint32Array);
    wasm.fire_mesh_take(handle, verts.args[0], floats, indices.args[0], count);
    return { verts: verts.view.slice(0, floats), indices: indices.view.slice(0, count) };
  }
  const attribute = (location, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };
  const buffer = (target, data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  // One list of instances per shape of piece.
  const shapes = [0, 1, 2, 4, 7, 8, 9, 10, 11, 12].map((id) => {
    const m = mesh(id);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, m.verts);
    attribute(0, 3, 8, 0); attribute(1, 3, 8, 3); attribute(2, 2, 8, 6);
    buffer(gl.ELEMENT_ARRAY_BUFFER, m.indices);
    const instances = buffer(gl.ARRAY_BUFFER, new Float32Array(1200 * 16), gl.DYNAMIC_DRAW);
    for (let k = 0; k < 4; k++) attribute(3 + k, 4, 16, k * 4, 1);
    gl.bindVertexArray(null);
    return { vao, instances, count: m.indices.length, data: new Float32Array(1200 * 16), used: 0 };
  });
  function decor(meshId, places) {
    const m = mesh(meshId);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, m.verts);
    attribute(0, 3, 8, 0); attribute(1, 3, 8, 3); attribute(2, 2, 8, 6);
    buffer(gl.ELEMENT_ARRAY_BUFFER, m.indices);
    buffer(gl.ARRAY_BUFFER, places);
    attribute(3, 4, 6, 0, 1); attribute(4, 2, 6, 4, 1);
    gl.bindVertexArray(null);
    return { vao, count: m.indices.length, instances: places.length / 6 };
  }
  const trees = decor(3, mesh(5).verts);
  const grass = decor(4, mesh(6).verts);

  const sparkVao = gl.createVertexArray();
  gl.bindVertexArray(sparkVao);
  const sparkBuffer = buffer(gl.ARRAY_BUFFER, new Float32Array(8), gl.DYNAMIC_DRAW);
  attribute(0, 4, 8, 0, 1); attribute(1, 4, 8, 4, 1);
  gl.bindVertexArray(null);
  let sparks = 0;
  const empty = gl.createVertexArray();

  const materials = lend(wasm, 22 * 16);
  const colours = lend(wasm, 1024);
  wasm.fire_tables(...materials.args, ...colours.args);
  const body = glTexture(gl, gl.RGBA16F, 256, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.FLOAT, colours.view);
  const ground = glTexture(gl, gl.RGBA8, 112, 112);

  // --- shadow of the main light -----------------------------------------------
  const SHADOW = quality.shadow;
  const cube = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
  gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.R16F, SHADOW, SHADOW);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, gl.LINEAR);
  const cubeDepth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, cubeDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  const faces = [0, 1, 2, 3, 4, 5].map((k) => {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + k, cube, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, cubeDepth);
    return fbo;
  });
  const DIRS = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];
  function faceMatrix(at, [f, up]) {
    const r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const dot = (a) => a[0] * at[0] + a[1] * at[1] + a[2] * at[2];
    const n = 0.05, far = 40, a = -(far + n) / (far - n), b = -2 * far * n / (far - n);
    const rows = [[...r, -dot(r)], [...u, -dot(u)], [-f[0] * a, -f[1] * a, -f[2] * a, dot(f) * a + b], [...f, -dot(f)]];
    const m = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) m[j * 4 + i] = rows[i][j];
    return m;
  }

  // --- targets -----------------------------------------------------------------
  let target = null;
  let screen = [2, 2];
  function resize(w, h, scale) {
    screen = [w, h];
    const width = Math.round(w * scale);
    const height = Math.round(h * scale);
    if (target) target.textures.forEach((t) => gl.deleteTexture(t));
    const textures = [];
    const tex = (format, x, y, filter) => {
      const t = glTexture(gl, format, Math.max(1, x), Math.max(1, y), filter);
      textures.push(t);
      return t;
    };
    const vw = Math.round(width * quality.volume);
    const vh = Math.round(height * quality.volume);
    const sceneColor = tex(gl.RGBA16F, width, height);
    const depth = tex(gl.DEPTH_COMPONENT24, width, height, gl.NEAREST);
    const volume = tex(gl.RGBA16F, vw, vh);
    const history = [tex(gl.RGBA16F, vw, vh), tex(gl.RGBA16F, vw, vh)];
    const bend = tex(gl.RGBA16F, vw, vh);
    const full = tex(gl.RGBA16F, width, height);
    const glow = [2, 4, 8, 16].map((k) => {
      const t = tex(gl.RGBA16F, width / k, height / k);
      return { t, fbo: glTarget(gl, [t]), w: Math.max(1, Math.floor(width / k)), h: Math.max(1, Math.floor(height / k)) };
    });
    target = {
      width, height, vw, vh, textures, sceneColor, depth, volume, bend, full, glow,
      history: history.map((t) => ({ t, fbo: glTarget(gl, [t]) })), sceneFbo: glTarget(gl, [sceneColor], depth), volumeFbo: glTarget(gl, [volume, bend]), fullFbo: glTarget(gl, [full]),
    };
  }

  // Blue noise by placing each next point where the earlier ones leave the most room.
  const blue = gl.createTexture();
  {
    const n = 64, energy = new Float32Array(n * n), ranks = new Uint8Array(n * n), taken = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) energy[k] = ((k * 2654435761) % 4096) * 1e-7;
    for (let rank = 0; rank < n * n; rank++) {
      let best = -1;
      for (let k = 0; k < n * n; k++) if (!taken[k] && (best < 0 || energy[k] < energy[best])) best = k;
      taken[best] = 1;
      ranks[best] = rank >> 4;
      const x = best % n, y = best >> 6;
      for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) energy[((y + j) & 63) * n + ((x + i) & 63)] += Math.exp(-(i * i + j * j) / 4.5);
    }
    gl.activeTexture(gl.TEXTURE16);
    gl.bindTexture(gl.TEXTURE_2D, blue);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, ranks);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  let turn = 0;
  let newest = 0;
  const eye = new Float32Array(16);

  const bind = (unit, t, kind = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); };
  const lightAt = new Float32Array(16);
  const lightColour = new Float32Array(12);

  function common(name, scene) {
    const p = programs[name];
    gl.useProgram(p.program);
    gl.uniformMatrix4fv(p.at('uViewProj'), false, scene.camera.subarray(0, 16));
    gl.uniform3fv(p.at('uEye'), scene.camera.subarray(16, 19));
    gl.uniform1f(p.at('uTime'), scene.time);
    gl.uniform4fv(p.at('uLightAt'), lightAt);
    gl.uniform3fv(p.at('uLightColour'), lightColour);
    return p;
  }
  function pieces(glassPass) {
    for (const s of shapes) {
      if (!s.used) continue;
      gl.bindVertexArray(s.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0, s.used);
    }
    void glassPass;
  }
  const drawDecor = (d) => {
    gl.bindVertexArray(d.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, 0, d.instances);
  };
  const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  return {
    resize,
    materials: materials.view.slice(),
    lights(list) {
      list.forEach((l, k) => {
        lightAt.set([l.x, l.y, l.z, 0], k * 4);
        lightColour.set(l.colour, k * 3);
      });
    },
    pieces(data, count) {
      for (const s of shapes) s.used = 0;
      for (let k = 0; k < count; k++) {
        const o = k * 16;
        const form = Math.floor(data[o + 15]);
        const s = data[o + 7] === 21 ? shapes[3] : shapes[form < 3 ? form : form + 1] ?? shapes[0];
        s.data.set(data.subarray(o, o + 16), s.used * 16);
        s.used += 1;
      }
      for (const s of shapes) {
        gl.bindBuffer(gl.ARRAY_BUFFER, s.instances);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.data.subarray(0, s.used * 16));
      }
    },
    sparks(data, count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 8), gl.DYNAMIC_DRAW);
      sparks = count;
    },
    ground(bytes) {
      bind(5, ground);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 112, 112, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    },
    render(scene) {
      const { width, height } = target;
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      for (let unit = 0; unit < 18; unit++) bind(unit, null);
      bind(6, null, gl.TEXTURE_CUBE_MAP);
      // Shadows of the main flame.
      const from = lightAt.subarray(0, 3);
      for (let k = 0; k < 6; k++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, faces[k]);
        gl.viewport(0, 0, SHADOW, SHADOW);
        gl.clearColor(1, 1, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const matrix = faceMatrix(from, DIRS[k]);
        for (const name of ['shadowPiece', 'shadowDecor']) {
          const p = programs[name];
          gl.useProgram(p.program);
          gl.uniformMatrix4fv(p.at('uViewProj'), false, matrix);
          gl.uniform3fv(p.at('uFrom'), from);
          if (name === 'shadowPiece') pieces(); else drawDecor(trees);
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.sceneFbo);
      gl.viewport(0, 0, width, height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      bind(4, body); bind(5, ground); bind(6, cube, gl.TEXTURE_CUBE_MAP); bind(7, gas.textures[1]);
      common('ground', scene);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      {
        const p = common('decor', scene);
        gl.uniform1f(p.at('uWindX'), scene.wind);
        drawDecor(trees);
        drawDecor(grass);
      }
      common('piece', scene);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      pieces();
      gl.disable(gl.BLEND);
      {
        const p = common('sky', scene);
        gl.uniform3fv(p.at('uRight'), scene.camera.subarray(19, 22));
        gl.uniform3fv(p.at('uUp'), scene.camera.subarray(22, 25));
        gl.uniform3fv(p.at('uForward'), scene.camera.subarray(25, 28));
        gl.uniform2fv(p.at('uTan'), scene.camera.subarray(28, 30));
        full();
      }
      gl.disable(gl.DEPTH_TEST);
      // The gas.
      {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.volumeFbo);
        gl.viewport(0, 0, target.vw, target.vh);
        const p = common('volume', scene);
        const [v, s, q, c] = gas.textures;
        bind(3, target.depth); bind(7, s); bind(8, q); bind(9, c); bind(15, v); bind(16, blue);
        turn = (turn + 0.6180339887) % 1;
        gl.uniform1f(p.at('uTurn'), turn);
        gl.uniform3fv(p.at('uRight'), scene.camera.subarray(19, 22));
        gl.uniform3fv(p.at('uUp'), scene.camera.subarray(22, 25));
        gl.uniform3fv(p.at('uForward'), scene.camera.subarray(25, 28));
        gl.uniform2fv(p.at('uTan'), scene.camera.subarray(28, 30));
        gl.uniform2f(p.at('uNearFar'), 0.1, 200);
        gl.uniform1i(p.at('uSteps'), scene.steps);
        full();
      }
      // A moving eye keeps less of the past.
      let moved = 0;
      for (let k = 0; k < 16; k++) { moved += Math.abs(scene.camera[k] - eye[k]); eye[k] = scene.camera[k]; }
      newest = 1 - newest;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.history[newest].fbo);
      gl.useProgram(programs.blend.program);
      bind(1, target.volume); bind(17, target.history[1 - newest].t);
      gl.uniform1f(programs.blend.at('uKeep'), moved < 0.01 ? 0.72 : moved < 0.2 ? 0.35 : 0.0);
      full();
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fullFbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(programs.composite.program);
      bind(0, target.sceneColor); bind(1, target.history[newest].t); bind(2, target.bend);
      full();
      if (sparks) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const p = common('sparks', scene);
        gl.uniform2f(p.at('uScreen'), width, height);
        bind(3, target.depth);
        gl.bindVertexArray(sparkVao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, sparks);
        gl.disable(gl.BLEND);
      }
      // Glow of what is bright.
      gl.useProgram(programs.bloom.program);
      let source = target.full;
      target.glow.forEach((level, k) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, level.fbo);
        gl.viewport(0, 0, level.w, level.h);
        bind(10, source);
        gl.uniform2f(programs.bloom.at('uStep'), 1.2 / level.w, 1.2 / level.h);
        gl.uniform1f(programs.bloom.at('uKeep'), k === 0 ? 0.7 : 0);
        full();
        source = level.t;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, screen[0], screen[1]);
      gl.useProgram(programs.post.program);
      bind(0, target.full);
      target.glow.forEach((level, k) => bind(11 + k, level.t));
      full();
    },
  };
}
