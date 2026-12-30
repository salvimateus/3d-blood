// GLSL sources. World space is metres with y up; the tank stands on the table at y = 0.
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
`;

// A warm studio: walls, a large key softbox, a window strip and a wooden floor.
const ENV = `
uniform vec3 uSun;
float softbox(vec3 d, vec3 axis, vec2 size, float soft) {
  vec3 a = normalize(axis);
  vec3 r = normalize(cross(a, vec3(0.0, 1.0, 0.001)));
  vec3 u = cross(r, a);
  float z = dot(d, a);
  if (z <= 0.0) return 0.0;
  vec2 p = vec2(dot(d, r), dot(d, u)) / z;
  vec2 q = smoothstep(size + soft, size - soft, abs(p));
  return q.x * q.y;
}
vec3 wall(vec3 d) {
  float h = d.y;
  vec3 base = mix(vec3(0.34, 0.26, 0.20), vec3(0.78, 0.70, 0.60), smoothstep(-0.45, 0.25, h));
  base = mix(base, vec3(0.93, 0.89, 0.83), smoothstep(0.25, 0.95, h));
  return base;
}
vec3 env(vec3 d) {
  vec3 c = wall(d) * 0.75;
  c += vec3(5.0, 4.5, 3.8) * softbox(d, uSun, vec2(0.34, 0.24), 0.05);
  c += vec3(1.7, 1.9, 2.2) * softbox(d, vec3(0.75, 0.32, -0.6), vec2(0.16, 0.42), 0.04);
  c += vec3(2.2, 2.0, 1.7) * softbox(d, vec3(-0.25, 0.5, -0.85), vec2(0.6, 0.07), 0.03);
  c += vec3(1.1, 1.0, 0.9) * softbox(d, vec3(0.0, 1.0, 0.25), vec2(0.5, 0.5), 0.2);
  return c;
}
`;

const NOISE = `
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float noise3(vec3 p) {
  return mix(noise(p.xz + floor(p.y) * 17.0), noise(p.xz + (floor(p.y) + 1.0) * 17.0), smoothstep(0.0, 1.0, fract(p.y)));
}
`;

const SHADOW = `
uniform sampler2DShadow uShadow;
uniform mat4 uLight;
float shadowAt(vec3 world) {
  vec3 s = (uLight * vec4(world, 1.0)).xyz * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return 1.0;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadow, 0));
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++) sum += texture(uShadow, vec3(s.xy + vec2(i, j) * texel * 1.4, s.z - 0.0018));
  return sum / 9.0;
}
`;

const FULL_VS = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const SHADERS = {
  background: [FULL_VS, `${HEAD}${ENV}${NOISE}
in vec2 vUv;
out vec4 color;
uniform vec3 uEye, uRight, uUp, uForward;
uniform vec2 uTan;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  vec3 d = normalize(uForward + uRight * p.x * uTan.x + uUp * p.y * uTan.y);
  vec3 c = wall(d) * 0.82;
  // The studio floor under the table, with the table's soft shadow.
  if (d.y < -0.02) {
    vec3 at = uEye + d * ((-1.38 - uEye.y) / d.y);
    float plank = floor(at.z / 0.28);
    float grain = noise(vec2(at.x * 3.0 + plank * 7.0, at.z * 38.0));
    vec3 wood = mix(vec3(0.20, 0.115, 0.055), vec3(0.31, 0.185, 0.095), grain * 0.6 + 0.4 * hash12(vec2(plank, 3.0)));
    wood *= 0.55 + 0.45 * smoothstep(0.0, 0.015, abs(fract(at.z / 0.28) - 0.5) * -1.0 + 0.5);
    float under = length(max(abs(at.xz) - vec2(1.6, 0.95), 0.0));
    wood *= mix(0.35, 1.0, smoothstep(0.0, 0.9, under));
    c = mix(wood * 1.5, c, smoothstep(6.0, 16.0, length(at.xz)));
  }
  c += vec3(0.10, 0.07, 0.04) * pow(max(dot(d, uSun), 0.0), 4.0);
  color = vec4(c, 1.0);
}`],

  mesh: [`${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aMat;
uniform mat4 uViewProj, uModel, uTankInverse;
uniform vec3 uScale;
out vec3 vWorld, vNormal, vColor, vLocal, vTank;
flat out float vMat;
void main() {
  vec3 p = aPos * uScale;
  vec4 world = uModel * vec4(p, 1.0);
  vWorld = world.xyz;
  vTank = (uTankInverse * world).xyz;
  vNormal = mat3(uModel) * (aNormal / uScale);
  vColor = aColor;
  vLocal = p;
  vMat = aMat;
  gl_Position = uViewProj * world;
}`, `${HEAD}${ENV}${NOISE}${SHADOW}
in vec3 vWorld, vNormal, vColor, vLocal, vTank;
flat in float vMat;
out vec4 color;
uniform vec3 uEye;
uniform sampler2D uCaustics;
uniform vec3 uBox;
uniform float uTime;
float causticNet(vec2 p, float t) {
  vec2 q = p * 6.5;
  q += vec2(sin(q.y * 1.3 + t * 1.1), cos(q.x * 1.1 - t * 0.9)) * 0.7;
  float a = 1.0 - abs(noise(q + vec2(t * 0.35, 0.0)) * 2.0 - 1.0);
  float b = 1.0 - abs(noise(q * 1.7 - vec2(0.0, t * 0.45)) * 2.0 - 1.0);
  return pow(a, 7.0) * 0.7 + pow(b, 9.0) * 0.5;
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vWorld);
  int mat = int(vMat + 0.5);
  vec3 albedo = vColor;
  float gloss = 60.0, spec = 0.35, mirror = 0.04;
  if (mat == 1 || mat == 4) {
    vec3 q = mat == 4 ? vLocal.xzy : vLocal.yxz;
    float plank = floor(q.y / (mat == 4 ? 0.19 : 0.05));
    float grain = noise3(vec3(q.x * 7.0 + plank * 5.3, q.y * 130.0 + noise(q.xz * 9.0) * 5.0, q.z * 7.0));
    albedo *= 0.72 + 0.5 * grain;
    albedo *= 0.85 + 0.3 * hash12(vec2(plank, 1.0));
    gloss = mat == 4 ? 120.0 : 24.0;
    spec = mat == 4 ? 0.5 : 0.12;
    mirror = mat == 4 ? 0.05 : 0.01;
  } else if (mat == 2) {
    gloss = 160.0; spec = 1.0; mirror = 0.55;
  } else if (mat == 3) {
    gloss = 90.0; spec = 0.45;
  } else if (mat == 6) {
    spec = 0.05; mirror = 0.0;
  } else if (mat == 5) {
    // White ceramic mosaic, which shows the refraction and the caustics.
    vec2 t = vTank.xz / 0.125;
    vec2 g = abs(fract(t) - 0.5);
    float grout = smoothstep(0.455, 0.485, max(g.x, g.y));
    float tone = hash12(floor(t));
    albedo = mix(mix(vec3(0.46, 0.62, 0.64), vec3(0.70, 0.72, 0.64), tone * tone), vec3(0.22, 0.27, 0.28), grout);
    gloss = 80.0; spec = 0.2;
  }
  float light = shadowAt(vWorld);
  float wet = 0.0;
  float caustic = 1.0;
  if (abs(vTank.x) < uBox.x && abs(vTank.z) < uBox.z && vTank.y > -0.01) {
    vec4 c = texture(uCaustics, vTank.xz / (2.0 * uBox.xz) + 0.5);
    if (c.a > 0.02) {
      float level = c.g / c.a;
      float under = smoothstep(level + 0.01, level - 0.03, vTank.y);
      // The mesh gives the large lens shapes; the net adds the fine filaments below the grid size.
      float net = causticNet(vTank.xz + n.xz * 0.02, uTime);
      float focus = mix(0.5, 2.4, clamp((c.r - 0.45) / 1.6, 0.0, 1.0)) * (0.72 + 1.1 * net);
      caustic = mix(1.0, focus, under * min(c.a, 1.0));
      wet = smoothstep(level + 0.07, level + 0.01, vTank.y);
    }
  }
  albedo *= mix(1.0, 0.82, wet);
  gloss = mix(gloss, 220.0, wet);
  spec = mix(spec, 0.9, wet);
  float sun = max(dot(n, uSun), 0.0);
  vec3 sky = mix(vec3(0.20, 0.15, 0.11), vec3(0.62, 0.62, 0.66), n.y * 0.5 + 0.5);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 h = normalize(uSun + v);
  vec3 c = albedo * (sky * 0.85 + vec3(2.1, 1.85, 1.55) * sun * light * caustic);
  c += vec3(2.0, 1.8, 1.55) * spec * pow(max(dot(n, h), 0.0), gloss) * light * sun * (gloss * 0.02 + 0.4);
  float fresnel = mirror + (1.0 - mirror) * rim * 0.25;
  c = mix(c, env(reflect(-v, n)) * (mat == 2 ? albedo * 1.5 : vec3(1.0)), fresnel * (mat == 2 ? 1.0 : 0.6));
  color = vec4(c, 1.0);
}`],

  depth: [`${HEAD}
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj, uModel;
uniform vec3 uScale;
void main() { gl_Position = uViewProj * uModel * vec4(aPos * uScale, 1.0); }`, `${HEAD}
void main() {}`],

  // Light through the surface to the tank floor, after Evan Wallace's area ratio.
  caustic: [`${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform vec3 uBox, uLocalSun;
out vec3 vFlat, vBent;
out float vHeight, vUp;
void main() {
  vec3 p = aPos - vec3(uBox.x, 0.0, uBox.z);
  vec3 flat_ = refract(-uLocalSun, vec3(0.0, 1.0, 0.0), 0.75);
  vec3 bent = refract(-uLocalSun, normalize(aNormal), 0.75);
  vFlat = p + flat_ * (p.y / -flat_.y);
  vBent = p + bent * (p.y / -bent.y);
  vHeight = p.y;
  vUp = aNormal.y;
  gl_Position = vec4(vBent.x / uBox.x, vBent.z / uBox.z, 0.0, 1.0);
}`, `${HEAD}
in vec3 vFlat, vBent;
in float vHeight, vUp;
out vec4 color;
void main() {
  if (vUp < 0.45) discard;
  float before = length(cross(dFdx(vFlat), dFdy(vFlat)));
  float after = length(cross(dFdx(vBent), dFdy(vBent)));
  float ratio = clamp(before / max(after, 1e-7), 0.0, 3.0);
  color = vec4(ratio, vHeight, 0.0, 1.0);
}`],

  waterBack: [`${HEAD}
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj, uTank;
uniform vec3 uBox;
void main() { gl_Position = uViewProj * uTank * vec4(aPos - vec3(uBox.x, 0.0, uBox.z), 1.0); }`, `${HEAD}
void main() {}`],

  water: [`${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aAir;
layout(location = 3) in float aThin;
uniform mat4 uViewProj, uTank;
uniform vec3 uBox;
out vec3 vWorld, vNormal, vLocal;
out float vAir, vThin;
void main() {
  vLocal = aPos - vec3(uBox.x, 0.0, uBox.z);
  vec4 world = uTank * vec4(vLocal, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uTank) * aNormal;
  vAir = aAir;
  vThin = aThin;
  gl_Position = uViewProj * world;
}`, `${HEAD}${ENV}${NOISE}${SHADOW}
in vec3 vWorld, vNormal, vLocal;
in float vAir, vThin;
out vec4 color;
uniform sampler2D uScene, uSceneDepth, uBackDepth;
uniform mat4 uViewProj;
uniform vec3 uEye, uForward, uAbsorb, uScatter, uBox;
uniform vec2 uScreen;
uniform float uTime, uIor, uCalm, uFoam;
float linear_(float d) { return 2.0 * 0.1 * 40.0 / (40.1 - (d * 2.0 - 1.0) * 39.9); }
void main() {
  vec2 uv = gl_FragCoord.xy / uScreen;
  vec3 v = normalize(uEye - vWorld);
  vec3 n = normalize(vNormal);
  float top = smoothstep(0.55, 0.9, n.y);
  // Ripples below the size of the grid.
  vec2 p = vLocal.xz;
  float t = uTime;
  float e = 0.012;
  #define RIPPLE(q) (noise((q) * 9.0 + vec2(t * 0.7, t * 0.45)) * 0.6 + noise((q) * 21.0 - vec2(t * 0.9, -t * 0.6)) * 0.3 + noise((q) * 47.0 + vec2(-t * 1.3, t)) * 0.1)
  float r0 = RIPPLE(p);
  vec2 slope = vec2(RIPPLE(p + vec2(e, 0.0)) - r0, RIPPLE(p + vec2(0.0, e)) - r0) / e;
  n = normalize(n - vec3(slope.x, 0.0, slope.y) * 0.0065 * uCalm * top);
  if (dot(n, v) < 0.0) n = normalize(n - v * dot(n, v) * 1.05);
  float cosv = clamp(dot(n, v), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);

  float here = linear_(gl_FragCoord.z);
  float cosf = max(dot(-v, uForward), 0.2);
  float back = linear_(texture(uBackDepth, uv).r);
  float behind = linear_(texture(uSceneDepth, uv).r);
  float thick = max(min(back, behind) - here, 0.0) / cosf;
  // Where the refracted ray leaves the water, seen on screen.
  vec3 bent = refract(-v, n, 1.0 / uIor);
  vec4 clip = uViewProj * vec4(vWorld + bent * min(thick, 0.45), 1.0);
  vec2 to = clamp(clip.xy / clip.w * 0.5 + 0.5, vec2(0.001), vec2(0.999));
  float there = linear_(texture(uSceneDepth, to).r);
  if (there < here) { to = uv; there = behind; }
  float depth = max(min(linear_(texture(uBackDepth, to).r), there) - here, 0.0) / cosf;
  depth = min(depth > 0.0 ? depth : thick, 2.5);
  vec3 through = texture(uScene, to).rgb;
  vec3 keep = exp(-uAbsorb * depth);
  float light = shadowAt(vWorld);
  vec3 body = uScatter * (0.65 + 0.55 * light + 0.5 * pow(max(dot(v, -uSun), 0.0), 2.0));
  vec3 c = through * keep + body * (1.0 - keep);

  vec3 r = reflect(-v, n);
  if (r.y < 0.0) r.y *= -0.4;
  vec3 mirror = env(normalize(r));
  c = mix(c, mirror, fresnel);
  float glint = pow(max(dot(reflect(-v, n), uSun), 0.0), 900.0) * 14.0 + pow(max(dot(reflect(-v, n), uSun), 0.0), 90.0) * 0.35;
  c += vec3(1.0, 0.92, 0.80) * glint * light;

  // Thin crests let the light through.
  c += vec3(0.05, 0.16, 0.15) * smoothstep(0.75, 0.25, vThin) * top * light * (1.0 - fresnel);
  float lace = noise(p * 38.0 + vec2(t * 0.3)) * 0.55 + noise(p * 90.0 - vec2(t * 0.2)) * 0.45;
  float foam = smoothstep(1.0 - vAir * 0.95, 1.12 - vAir * 0.8, lace) * smoothstep(0.05, 0.35, vAir);
  // Foam is a layer on the surface, never a patch on the face against the glass.
  foam *= smoothstep(0.25, 0.7, normalize(vNormal).y);
  vec3 white = vec3(0.86, 0.90, 0.92) * (0.55 + 0.65 * light * max(dot(n, uSun), 0.0) + 0.2);
  c = mix(c, white, foam * 0.9 * uFoam);
  // The meniscus: a bright line where the surface meets the glass.
  float wall = max(max(1.0 - smoothstep(0.0, 0.02, vLocal.x + uBox.x), 1.0 - smoothstep(0.0, 0.02, uBox.x - vLocal.x)),
                   max(1.0 - smoothstep(0.0, 0.02, vLocal.z + uBox.z), 1.0 - smoothstep(0.0, 0.02, uBox.z - vLocal.z)));
  float corner = smoothstep(0.97, 0.75, abs(normalize(vNormal).y)) * smoothstep(0.12, 0.4, normalize(vNormal).y);
  c += vec3(0.75, 0.85, 0.88) * wall * corner * 0.75;
  color = vec4(c, 1.0);
}`],

  // Water outside the tank: a clear body with a bright skin, blended over what lies behind.
  stream: [`${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aAir;
layout(location = 3) in float aBody;
uniform mat4 uViewProj, uTank;
uniform vec3 uBox;
out vec3 vWorld, vNormal, vLocal;
out float vAir, vBody;
void main() {
  vLocal = aPos - vec3(uBox.x, 0.0, uBox.z);
  vec4 world = uTank * vec4(vLocal, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uTank) * aNormal;
  vAir = aAir;
  vBody = aBody;
  gl_Position = uViewProj * world;
}`, `${HEAD}${ENV}${NOISE}
in vec3 vWorld, vNormal, vLocal;
in float vAir, vBody;
out vec4 color;
uniform vec3 uEye, uAbsorb, uScatter;
uniform float uTime, uFoam;
void main() {
  vec3 v = normalize(uEye - vWorld);
  vec3 n = normalize(vNormal);
  bool tub = vBody > 0.75;
  vec2 q = tub ? vLocal.xz * 14.0 : vec2(vLocal.x * 40.0 + vLocal.z * 9.0, vLocal.y * 14.0 + uTime * 26.0);
  float a = noise(q + vec2(uTime * 0.6, 0.0));
  float b = noise(q * 2.3 - vec2(0.0, uTime * 0.9));
  n = normalize(n + vec3(a - 0.5, 0.0, b - 0.5) * (tub ? 0.14 : 0.22));
  if (dot(n, v) < 0.0) n = -n;
  float cosv = clamp(dot(n, v), 0.0, 1.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - cosv, 4.0);
  vec3 r = reflect(-v, n);
  if (r.y < 0.0) r.y *= -0.4;
  vec3 tint = uScatter * 1.3 + exp(-uAbsorb * (tub ? 0.5 : 0.18)) * (tub ? 0.07 : 0.22);
  float alpha = tub ? 0.8 : 0.34 + 0.35 * (1.0 - cosv);
  // Ripples catch the light in the tub.
  if (tub) tint += vec3(0.5, 0.65, 0.65) * pow(1.0 - abs(a - b), 14.0) * 0.35;
  vec3 c = mix(tint, env(normalize(r)), fresnel);
  float glint = pow(max(dot(r, uSun), 0.0), 120.0);
  c += vec3(1.0, 0.93, 0.82) * glint * 2.5;
  alpha = clamp(alpha + fresnel * 0.6 + glint, 0.0, 1.0);
  float white = vAir * uFoam * smoothstep(0.25, 0.8, b * 0.6 + a * 0.5);
  c = mix(c, vec3(0.9, 0.93, 0.95), white * 0.85);
  alpha = max(alpha, white * 0.85);
  color = vec4(c * alpha, alpha);
}`],

  glass: [`${HEAD}
uniform mat4 uViewProj, uTank;
uniform vec3 uBox;
out vec3 vWorld, vNormal;
out vec2 vEdge;
void main() {
  int side = gl_VertexID / 6;
  int corner = int[6](0, 1, 2, 2, 1, 3)[gl_VertexID % 6];
  float a = float(corner & 1) * 2.0 - 1.0;
  float b = float(corner >> 1);
  vec3 p = side < 2 ? vec3(a * uBox.x, b * 0.68, (side == 0 ? 1.0 : -1.0) * (uBox.z + 0.004))
                    : vec3((side == 2 ? 1.0 : -1.0) * (uBox.x + 0.004), b * 0.68, a * uBox.z);
  vec3 n = side == 0 ? vec3(0, 0, 1) : side == 1 ? vec3(0, 0, -1) : side == 2 ? vec3(1, 0, 0) : vec3(-1, 0, 0);
  vec4 world = uTank * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uTank) * n;
  vEdge = vec2(a, b);
  gl_Position = uViewProj * world;
}`, `${HEAD}${ENV}
in vec3 vWorld, vNormal;
in vec2 vEdge;
out vec4 color;
uniform vec3 uEye;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vWorld);
  if (dot(n, v) < 0.0) n = -n;
  float fresnel = 0.035 + 0.965 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  float streak = smoothstep(0.035, 0.0, abs(vEdge.x * 0.8 - vEdge.y * 0.35 - 0.42)) + 0.5 * smoothstep(0.018, 0.0, abs(vEdge.x * 0.8 - vEdge.y * 0.35 - 0.51));
  float lip = smoothstep(0.985, 1.0, vEdge.y);
  vec3 c = env(reflect(-v, n)) * fresnel * 0.8 + vec3(0.9, 0.95, 1.0) * streak * 0.035 + vec3(0.45, 0.75, 0.70) * lip * 0.6;
  float alpha = fresnel * 0.5 + 0.015 + lip * 0.4;
  color = vec4(c, alpha);
}`],

  sprite: [`${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aLife;
layout(location = 2) in vec3 aVelocity;
layout(location = 3) in float aKind;
uniform mat4 uViewProj, uTank;
uniform vec3 uBox;
uniform float uPixels, uBack;
uniform int uUnder;
flat out float vKind, vLife;
void main() {
  vec3 p = aPos - aVelocity * uBack - vec3(uBox.x, 0.0, uBox.z);
  gl_Position = uViewProj * uTank * vec4(p, 1.0);
  int kind = int(aKind + 0.5);
  float size = kind == 1 ? 0.02 : kind == 2 ? 0.0075 : kind == 3 ? 0.012 : 0.01;
  size *= 0.6 + 0.8 * fract(float(gl_VertexID) * 0.618);
  gl_PointSize = clamp(size * uPixels / gl_Position.w, 1.0, 14.0);
  // Bubbles are drawn under the water, everything else over it.
  if ((kind == 2) != (uUnder == 1)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vKind = aKind;
  vLife = aLife;
}`, `${HEAD}
flat in float vKind, vLife;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  int kind = int(vKind + 0.5);
  // A thin raft of foam seen almost edge on.
  if (kind == 1) p.y *= 2.4;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float fade = clamp(vLife * 2.0, 0.0, 1.0);
  if (kind == 1) {
    float a = (1.0 - r * r) * 0.5 * fade;
    color = vec4(vec3(0.95, 0.97, 0.98) * a, a);
  } else if (kind == 2) {
    float a = (smoothstep(0.25, 0.8, r) * 0.7 + 0.15) * fade;
    color = vec4(vec3(0.85, 0.95, 1.0) * a, a);
  } else {
    // A drop: clear in the middle, bright at the rim and at one glint.
    float glint = smoothstep(0.25, 0.0, length(p - vec2(-0.3, -0.35)));
    float a = (0.62 - 0.3 * r) * fade;
    color = vec4(vec3(0.82, 0.9, 0.94) * a + glint * fade * 0.8, a);
  }
}`],

  particles: [`${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aVelocity;
uniform mat4 uViewProj, uTank;
uniform vec3 uBox;
uniform float uPixels, uBack;
out vec3 vColor;
void main() {
  vec3 p = aPos - aVelocity * uBack - vec3(uBox.x, 0.0, uBox.z);
  gl_Position = uViewProj * uTank * vec4(p, 1.0);
  gl_PointSize = 0.026 * uPixels / gl_Position.w;
  float s = clamp(length(aVelocity) / 2.5, 0.0, 1.0);
  vColor = mix(vec3(0.02, 0.16, 0.42), vec3(0.05, 0.55, 0.65), smoothstep(0.0, 0.4, s));
  vColor = mix(vColor, vec3(0.95, 0.96, 0.9), smoothstep(0.4, 1.0, s));
  vColor *= 0.75 + 0.5 * aPos.y;
}`, `${HEAD}
in vec3 vColor;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  color = vec4(vColor * (0.55 + 0.65 * sqrt(1.0 - r) - 0.12 * p.y), 1.0);
}`],

  post: [FULL_VS, `${HEAD}${NOISE}
in vec2 vUv;
out vec4 color;
uniform sampler2D uImage;
uniform vec2 uTexel;
vec3 tone(vec3 x) {
  x *= 0.82;
  return pow(clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2));
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 m = tone(texture(uImage, vUv).rgb);
  vec3 nw = tone(texture(uImage, vUv + uTexel * vec2(-1, -1)).rgb);
  vec3 ne = tone(texture(uImage, vUv + uTexel * vec2(1, -1)).rgb);
  vec3 sw = tone(texture(uImage, vUv + uTexel * vec2(-1, 1)).rgb);
  vec3 se = tone(texture(uImage, vUv + uTexel * vec2(1, 1)).rgb);
  float lm = luma(m), a = luma(nw), b = luma(ne), c = luma(sw), d = luma(se);
  float lo = min(lm, min(min(a, b), min(c, d))), hi = max(lm, max(max(a, b), max(c, d)));
  vec3 out_ = m;
  if (hi - lo > max(0.035, hi * 0.11)) {
    vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03125, 0.0078)), -6.0, 6.0) * uTexel;
    vec3 near_ = 0.5 * (tone(texture(uImage, vUv - dir / 6.0).rgb) + tone(texture(uImage, vUv + dir / 6.0).rgb));
    vec3 far_ = near_ * 0.5 + 0.25 * (tone(texture(uImage, vUv - dir * 0.5).rgb) + tone(texture(uImage, vUv + dir * 0.5).rgb));
    out_ = luma(far_) < lo || luma(far_) > hi ? near_ : far_;
  }
  vec2 q = vUv - 0.5;
  out_ *= 1.0 - 0.28 * dot(q, q);
  out_ += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(out_, 1.0);
}`],
};
