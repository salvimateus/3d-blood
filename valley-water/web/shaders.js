// GLSL. Surface detail comes from one tiling noise texture and from world position.
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

const FRAME = `
uniform mat4 uViewProj, uShadowMatrix;
uniform vec3 uEye, uSun;
uniform float uTime, uFine;
uniform vec4 uGrid; // nx, nz, cell size, unused
uniform sampler2D uState, uExtra, uBed, uNoise;
const vec2 WORLD = vec2(220.0, 110.0);
const vec3 SUN_COLOR = vec3(3.5, 3.05, 2.45);
`;

const SKY = `
vec3 skyColor(vec3 d, float detail) {
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.62, 0.70, 0.78), vec3(0.16, 0.33, 0.62), pow(up, 0.55));
  float toSun = max(dot(d, uSun), 0.0);
  c += vec3(0.55, 0.38, 0.2) * pow(toSun, 6.0) * 0.55;
  if (detail > 0.0 && d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.16) * 0.11 + vec2(uTime * 0.0016, 0.0);
    float n = texture(uNoise, p).a * 0.65 + texture(uNoise, p * 3.1 + 0.37).a * 0.35;
    float cloud = smoothstep(0.47, 0.68, n) * smoothstep(0.0, 0.14, d.y);
    c = mix(c, vec3(0.93, 0.91, 0.90) + vec3(0.3, 0.2, 0.1) * pow(toSun, 4.0), cloud * 0.85);
  }
  c += SUN_COLOR * (pow(toSun, 1400.0) * 3.0 + pow(toSun, 120.0) * 0.12) * detail;
  return c;
}
vec3 haze(vec3 color, vec3 world) {
  vec3 to = world - uEye;
  float dist = length(to);
  float low = exp(-max(world.y - 2.0, 0.0) * 0.05);
  float f = 1.0 - exp(-max(dist - 70.0, 0.0) * (0.0007 + 0.0010 * low));
  vec3 d = to / dist;
  vec3 air = skyColor(normalize(vec3(d.x, max(d.y, 0.04), d.z)), 0.0);
  return mix(color, air, f);
}
`;

const SHADOW = `
uniform sampler2DShadow uShadow;
float sunlight(vec3 world, vec3 n) {
  vec4 p = uShadowMatrix * vec4(world + n * 0.12, 1.0);
  vec3 s = p.xyz / p.w * 0.5 + 0.5;
  if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadow, 0));
  float sum = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
    sum += texture(uShadow, vec3(s.xy + vec2(i, j) * texel * 1.3, s.z - 0.0006));
  return sum / 9.0;
}
`;

const SOLID_VS = `${HEAD}${FRAME}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aMaterial;
layout(location = 4) in vec4 aPlace;
layout(location = 5) in vec2 aTurn;
uniform mat4 uModel;
uniform int uInstanced;
out vec3 vWorld, vNormal, vColor, vRest;
out float vTint;
flat out int vMaterial;
void main() {
  vec3 p = aPos, n = aNormal;
  vRest = aPos;
  vTint = 0.0;
  if (uInstanced == 1) {
    float c = cos(aTurn.x), s = sin(aTurn.x);
    mat3 turn = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    p = turn * p * aPlace.w;
    n = turn * n;
    float sway = sin(uTime * 1.3 + aPlace.x * 0.7 + aPlace.z * 0.9) * (aMaterial > 6.5 ? 0.09 : 0.006);
    p.x += sway * aPos.y * aPos.y * aPlace.w;
    p += aPlace.xyz;
    vTint = aTurn.y;
    vRest = aPos * aPlace.w;
  }
  vec4 world = uModel * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uModel) * n;
  vColor = aColor;
  vMaterial = int(aMaterial);
  gl_Position = uViewProj * world;
}`;

const SOLID_FS = `${HEAD}${FRAME}${SKY}${SHADOW}
in vec3 vWorld, vNormal, vColor, vRest;
in float vTint;
flat in int vMaterial;
out vec4 color;
uniform vec3 uFocus;
uniform int uInstanced;

vec4 tri(vec3 p, vec3 n, float scale) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  return texture(uNoise, p.zy * scale) * w.x + texture(uNoise, p.xz * scale) * w.y + texture(uNoise, p.xy * scale) * w.z;
}
// Perturbs the normal with the slopes held in the noise.
vec3 bump(vec3 n, vec3 p, float scale, float strength) {
  vec4 t = tri(p, n, scale);
  vec3 g = vec3(t.r - 0.5, 0.0, t.g - 0.5);
  return normalize(n - (g - n * dot(g, n)) * strength);
}

vec3 stone(vec3 p, vec3 n, float tone) {
  vec4 mid = tri(p, n, 0.17);
  vec4 fine = tri(p, n, 1.1);
  float strata = texture(uNoise, vec2(p.y * 0.16 + mid.a * 0.3, tone * 0.37)).a;
  vec3 c = mix(vec3(0.17, 0.145, 0.12), vec3(0.42, 0.365, 0.29), smoothstep(0.28, 0.68, strata * 0.5 + mid.a * 0.5) * (0.6 + tone * 0.6));
  return c * (0.65 + 0.7 * fine.a) * (1.0 - smoothstep(0.75, 1.0, tri(p, n, 0.31).b) * 0.4);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 face_ = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(face_, uEye - vWorld) < 0.0) face_ = -face_;
  if (!gl_FrontFacing && (vMaterial == 2 || vMaterial == 7)) n = -n;
  vec3 p = vWorld;
  vec3 albedo = vec3(0.2);
  float gloss = 0.0, shine = 40.0, ao = 1.0, through = 0.0;

  vec2 uv = p.xz / WORLD;
  vec4 water = texture(uState, uv);
  float depth = water.r;
  float ever = texture(uExtra, uv).g;
  float nearWater = max(depth, 0.0);
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(k < 2 ? (k == 0 ? 0.55 : -0.55) : 0.0, k < 2 ? 0.0 : (k == 2 ? 0.55 : -0.55));
    nearWater = max(nearWater, texture(uState, (p.xz + o) / WORLD).r);
  }

  if (uInstanced == 1 && (vMaterial == 5 || vMaterial == 6)) {
    // Trees between the eye and the point of interest fade out of the way.
    vec3 line = uFocus - uEye;
    float along = clamp(dot(p - uEye, line) / dot(line, line), 0.0, 0.85);
    float off = length(p - uEye - line * along);
    float clear = smoothstep(1.5 + along * 4.0, 3.0 + along * 6.0, off);
    if (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) > clear) discard;
  }

  if (vMaterial == 0) {
    float e = vColor.x, basin = vColor.y, hollow = vColor.z;
    vec4 big = texture(uNoise, p.xz * 0.021);
    vec4 mid = tri(p, n, 0.16);
    vec4 fine = tri(p, n, 0.9);
    float slope = 1.0 - n.y;
    // Steep ground takes its projection from the true face, so that nothing smears.
    float wall = smoothstep(0.72, 0.45, face_.y);
    vec3 rock = stone(p, wall > 0.0 ? face_ : n, 0.6);
    vec3 grass = mix(vec3(0.030, 0.062, 0.014), vec3(0.11, 0.12, 0.033), smoothstep(0.35, 0.65, big.a));
    grass = mix(grass, vec3(0.055, 0.085, 0.018), mid.a * 0.6) * (0.55 + 0.95 * fine.a);
    vec3 soil = vec3(0.12, 0.082, 0.05) * (0.6 + 0.8 * fine.a);
    vec3 land = mix(soil, grass, smoothstep(0.38, 0.52, big.a * 0.6 + mid.a * 0.4 + 0.05));
    float steep = smoothstep(0.23, 0.40, slope + (mid.a - 0.5) * 0.25);
    land = mix(land, rock, steep);
    // Pebbles and sand in the bed of the stream.
    vec4 stones = texture(uNoise, p.xz * 0.37 + mid.rg * 0.2);
    vec3 gravel = mix(vec3(0.17, 0.13, 0.085), vec3(0.34, 0.30, 0.24), smoothstep(0.35, 0.65, stones.a * 0.6 + fine.a * 0.4)) * (1.0 - 0.2 * stones.b) * (0.65 + 0.7 * fine.a);
    gravel = mix(gravel, rock, smoothstep(0.3, 0.6, slope));
    float bedness = smoothstep(0.9, -0.1, e + (mid.a - 0.5) * 1.4) * (1.0 - basin);
    land = mix(land, gravel, bedness);
    // The dry basin: plates of mud with cracks between them.
    float plates = texture(uNoise, p.xz * 0.045 + mid.rg * 0.012).b;
    float small = texture(uNoise, p.xz * 0.13 + 0.31).b;
    float crack = max(smoothstep(0.62, 0.93, plates), smoothstep(0.75, 0.97, small) * 0.6);
    vec3 mud = mix(vec3(0.30, 0.215, 0.135), vec3(0.42, 0.33, 0.22), big.a) * (0.85 + 0.3 * fine.a);
    mud = mix(mud, vec3(0.075, 0.048, 0.03), crack);
    land = mix(land, mud, basin * (1.0 - smoothstep(0.2, 0.4, slope)));
    albedo = mix(land, rock, wall);
    albedo = mix(albedo, vec3(0.028, 0.03, 0.026), smoothstep(0.08, 0.9, depth) * basin);
    n = normalize(mix(n, face_, wall));
    steep = max(steep, wall);
    n = bump(n, p, 0.55, mix(1.1, 2.6, steep));
    n = bump(n, p, 0.13, steep * 2.0);
    ao = clamp(1.0 - hollow * 0.55, 0.55, 1.15) * (1.0 - basin * crack * 0.3);
  } else if (vMaterial == 1) {
    vec4 mid = tri(p, n, 0.23);
    vec4 fine = tri(p, n, 1.1);
    // Flat facets break the round look of the mesh.
    n = normalize(mix(n, face_, 0.3));
    albedo = stone(p, n, vColor.x);
    n = bump(n, p, 0.7, 2.2);
    n = bump(n, p, 0.19, 1.3);
    float moss = smoothstep(0.55, 0.85, n.y + (mid.a - 0.5) * 0.9) * smoothstep(0.42, 0.6, texture(uNoise, p.xz * 0.06).a);
    albedo = mix(albedo, vec3(0.085, 0.13, 0.025) * (0.6 + 0.9 * fine.a), moss * 0.9);
    ao = mix(0.55, 1.0, smoothstep(-0.5, 0.7, vColor.z));
  } else if (vMaterial == 2) {
    float grain = texture(uNoise, vec2(vRest.y * 2.3 + vRest.x * 0.05, vRest.z * 0.17 + vColor.x)).a;
    albedo = mix(vec3(0.11, 0.065, 0.03), vec3(0.33, 0.20, 0.095), grain) * (0.6 + vColor.x * 0.8);
    if (vColor.y > 0.5) albedo = vec3(0.42, 0.045, 0.03) * (0.8 + 0.4 * grain);
    n = bump(n, p, 1.7, 0.6);
  } else if (vMaterial == 3) {
    vec4 rust = tri(p, n, 0.8);
    albedo = mix(vec3(0.045, 0.045, 0.05), vec3(0.17, 0.07, 0.025), smoothstep(0.45, 0.7, rust.a)) * (0.6 + vColor.x);
    gloss = 0.5; shine = 60.0;
  } else if (vMaterial == 4) {
    vec4 mid = tri(p, n, 0.35);
    vec4 fine = tri(p, n, 1.6);
    albedo = mix(vec3(0.20, 0.185, 0.155), vec3(0.42, 0.37, 0.29), vColor.x * 0.6 + mid.a * 0.4) * (0.65 + 0.7 * fine.a);
    n = bump(n, p, 0.9, 1.4);
    float moss = smoothstep(0.52, 0.72, mid.a) * smoothstep(25.0, 22.0, p.y);
    albedo = mix(albedo, vec3(0.08, 0.12, 0.025), moss);
  } else if (vMaterial == 5) {
    float fine = texture(uNoise, p.xz * 0.9 + p.y * 0.4).a;
    // A fringe of needles at the rim of each layer of branches.
    float rim = vColor.y > 0.75 ? 1.0 - (vColor.y - 0.5) * 2.0 : vColor.y * 2.0;
    float tuft = texture(uNoise, vec2(atan(vRest.z, vRest.x) * 2.3, length(vRest.xz) * 0.9 + vRest.y * 0.37)).b;
    if (rim > 0.45 && tuft < (rim - 0.45) * 1.25) discard;
    albedo = mix(vec3(0.018, 0.052, 0.022), vec3(0.075, 0.125, 0.035), vTint * 0.7 + vColor.x * 0.3) * (0.4 + 1.3 * fine);
    ao = vColor.y > 0.75 ? 0.35 : mix(0.55, 1.1, vColor.x);
    through = 0.35;
  } else if (vMaterial == 6) {
    float bark = texture(uNoise, vec2(atan(n.z, n.y) * 0.7, p.x * 0.11 + p.z * 0.07)).a;
    albedo = mix(vec3(0.055, 0.032, 0.018), vec3(0.19, 0.12, 0.065), bark);
    n = bump(n, p, 1.3, 1.5);
  } else {
    // The cut end of a log, or a blade of grass.
    if (vMaterial >= 7) {
      albedo = mix(vec3(0.04, 0.085, 0.012), vec3(0.24, 0.28, 0.07), vColor.x) * (0.7 + vTint * 0.7);
      ao = mix(0.45, 1.0, vColor.x);
      through = 0.45;
      n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.6));
    }
  }
  if (vMaterial == 6 && abs(fract(vColor.x * 10.0)) < 0.01) {
    float r = length(vRest.yz);
    albedo = mix(vec3(0.34, 0.23, 0.12), vec3(0.20, 0.13, 0.065), step(0.55, fract(r * 17.0)));
  }

  float close = 1.0 - smoothstep(14.0, 46.0, length(uEye - p));
  if (close > 0.0 && (vMaterial <= 1 || vMaterial == 4)) {
    vec4 g1 = tri(p, n, 1.9);
    vec4 g2 = tri(p, n, 5.3);
    float grain = (g1.r - 0.5) + (g1.g - 0.5) + (g2.r - 0.5) + (g2.g - 0.5);
    albedo *= 1.0 + clamp(grain * 1.5, -0.55, 0.7) * close;
    n = normalize(n + vec3(g2.r - 0.5, 0.0, g2.g - 0.5) * close * 0.9);
  }

  // Ground that the water touched stays dark; near water it also shines.
  float wet = 0.0, soaked = 0.0;
  if (vMaterial <= 1 || vMaterial == 4) {
    soaked = smoothstep(0.004, 0.06, nearWater);
    wet = max(soaked, smoothstep(0.0, 0.03, ever) * (vMaterial == 4 ? 0.4 : 0.85));
    if (vMaterial == 1) {
      // Stone is wet up to a ragged line a little above the water beside it.
      float line = -100.0;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec2 at = (p.xz + vec2(i, j) * 0.55) / WORLD;
        float h = texture(uState, at).r;
        if (h > 0.03) line = max(line, texture(uBed, at).r + h);
      }
      float ragged = tri(p, n, 0.47).a;
      soaked = 1.0 - smoothstep(0.02, 0.4, p.y - line - ragged * 0.5);
      wet = max(soaked, wet * 0.25);
    }
    albedo *= mix(1.0, 0.45, wet);
    if (uFine > 0.5) {
      float soon = 0.0;
      for (int k = 0; k < 8; k++) {
        float a = float(k) * 0.785398 + 0.39;
        vec2 at = (p.xz + vec2(cos(a), sin(a)) * 1.1) / WORLD;
        // New water nearby: wet, and its ground still counts as young.
        if (texture(uState, at).r > 0.02 && texture(uExtra, at).g < 0.25) soon += 0.25;
      }
      albedo *= mix(1.0, 0.5, clamp(soon, 0.0, 1.0));
    }
    gloss = max(gloss, soaked * 0.3 + wet * 0.05);
    // Extremo: wet stone mirrors the sky.
    if (uFine > 0.5 && (vMaterial == 1 || vMaterial == 4)) gloss = max(gloss, soaked * 0.85);
    shine = 90.0;
  }

  float shadow = sunlight(vWorld, n);
  float face = max(dot(n, uSun), 0.0);
  if (through > 0.0) face = mix(face, 0.35 + 0.65 * max(dot(n, uSun), 0.0), through);
  float under = smoothstep(0.01, 0.12, depth);
  vec3 sun = SUN_COLOR * face * shadow;
  // Light that the moving surface gathers on the bed.
  if (under > 0.0 && p.y < texture(uBed, uv).r + depth + 0.05) {
    vec2 q = p.xz * 0.23 - vec2(uTime * 0.05, uTime * 0.011);
    float a = texture(uNoise, q + vec2(uTime * 0.021, uTime * 0.013)).b;
    float b = texture(uNoise, q * 1.31 - vec2(uTime * 0.017, uTime * 0.023)).b;
    sun *= 1.0 + (pow(min(a, b), 2.0) * (uFine > 0.5 ? 4.2 : 3.2) - (uFine > 0.5 ? 0.3 : 0.25)) * under * exp(-depth * (uFine > 0.5 ? 0.45 : 0.7));
  }
  vec3 ambient = mix(vec3(0.16, 0.12, 0.085), vec3(0.34, 0.46, 0.68), n.y * 0.5 + 0.5) * ao;
  vec3 c = albedo * (sun + ambient);
  vec3 view = normalize(uEye - vWorld);
  if (gloss > 0.0) {
    vec3 r = reflect(-view, n);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    c += gloss * (fresnel * skyColor(r, 0.0) * 0.55 + SUN_COLOR * pow(max(dot(r, uSun), 0.0), shine) * shadow * 0.18);
  }
  if (through > 0.0) c += albedo * SUN_COLOR * pow(max(dot(-view, uSun), 0.0), 4.0) * through * shadow;
  color = vec4(haze(c, vWorld), 1.0);
}`;

const FULL_VS = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.99999, 1.0);
}`;

// The water surface, one patch of cells for each wet tile. The vertices sit on the cell centres.
const WATER_VS = `${HEAD}${FRAME}
layout(location = 0) in vec2 aCell;
layout(location = 1) in vec2 aTile;
out vec3 vWorld, vNormal;
out vec4 vFlow; // velocity, foam, mud
uniform sampler2D uOcc;
uniform int uCull, uStride, uAcross;

ivec2 keep(ivec2 c) { return clamp(c, ivec2(0), ivec2(uGrid.xy) - 1); }

const ivec2 AROUND[8] = ivec2[8](ivec2(1, 0), ivec2(1, 1), ivec2(0, 1), ivec2(-1, 1), ivec2(-1, 0), ivec2(-1, -1), ivec2(0, -1), ivec2(1, -1));

// Height of the surface at a cell. A dry cell takes the level of its wet neighbours, but never
// above its own ground, so that no water ever stands in the air.
float level(ivec2 c, out vec4 flow, out float wet) {
  c = keep(c);
  wet = 0.0;
  vec4 s = texelFetch(uState, c, 0);
  float b = texelFetch(uBed, c, 0).r;
  if (s.r > 0.004) {
    flow = vec4(s.gb, s.a, texelFetch(uExtra, c, 0).r);
    wet = 1.0;
    // A front or a free edge is rounded down to the ground; a wall or a bank holds the water up.
    float top = b + s.r;
    float held = 0.0;
    int near = max(int(0.55 / uGrid.z + 0.5), 1);
    for (int k = 0; k < 16; k++) {
      ivec2 q = keep(c + AROUND[k & 7] * (k < 8 ? near : near * 3));
      held += texelFetch(uState, q, 0).r > 0.004 || texelFetch(uBed, q, 0).r > top - 0.12 ? 0.0625 : 0.0;
    }
    return b + s.r * mix(0.08, 1.0, smoothstep(0.3, 1.0, held));
  }
  float sum = 0.0, count = 0.0;
  vec4 mean = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = keep(c + ivec2(i, j));
    vec4 t = texelFetch(uState, q, 0);
    if (t.r > 0.004) {
      sum += texelFetch(uBed, q, 0).r + t.r;
      mean += vec4(t.gb, t.a, texelFetch(uExtra, q, 0).r);
      count += 1.0;
    }
  }
  if (count == 0.0) { flow = vec4(0.0); return b - 0.25; }
  flow = mean / count;
  return min(sum / count, b - 0.015);
}

void main() {
  ivec2 c = ivec2(aTile + aCell);
  if (uCull == 1) {
    // The GPU water lists no tiles: every patch is drawn and the dry ones collapse.
    ivec2 tile = ivec2(gl_InstanceID % uAcross, gl_InstanceID / uAcross);
    ivec2 blocks = ivec2(uGrid.xy) / 32;
    bool live = false;
    for (int j = 0; j < uStride && !live; j++) for (int i = 0; i < uStride; i++) {
      if (texelFetch(uOcc, min(tile * uStride + ivec2(i, j), blocks - 1), 0).r > 0.5) { live = true; break; }
    }
    if (!live) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vWorld = vec3(0.0); vNormal = vec3(0.0); vFlow = vec4(0.0); return; }
    c = (tile * 32 + ivec2(aCell)) * uStride;
  }
  vec4 flow, other;
  float here;
  float y = level(c, flow, here);
  float dx = uGrid.z;
  float wl, wr, wd, wu;
  int s = uCull == 1 ? uStride : 1;
  float l = level(c - ivec2(s, 0), other, wl), r = level(c + ivec2(s, 0), other, wr);
  float d = level(c - ivec2(0, s), other, wd), u = level(c + ivec2(0, s), other, wu);
  dx *= float(s);
  l = mix(y, l, wl); r = mix(y, r, wr); d = mix(y, d, wd); u = mix(y, u, wu);
  // A step of the fall or a shore must not tip the light.
  float most = dx * 0.7;
  float sx = clamp(r - y, -most, most) + clamp(y - l, -most, most);
  float sz = clamp(u - y, -most, most) + clamp(y - d, -most, most);
  vNormal = normalize(vec3(-sx, 2.0 * dx, -sz));
  vFlow = flow;
  vec2 at = (vec2(keep(c)) + 0.5) * uGrid.z;
  vWorld = vec3(at.x, y, at.y);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

const WATER_FS = `${HEAD}${FRAME}${SKY}${SHADOW}
in vec3 vWorld, vNormal;
in vec4 vFlow;
out vec4 color;
uniform sampler2D uScene, uDepth;
uniform vec2 uScreen, uNearFar;
uniform float uLip;
uniform int uReflect;

float away(float d) {
  float z = d * 2.0 - 1.0;
  return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
}
// Two copies of the noise ride with the flow and take turns, so that it never stretches for long.
vec4 riding(vec2 p, vec2 flow, float scale, float period, float shift) {
  float a = fract(uTime / period + shift), b = fract(uTime / period + shift + 0.5);
  vec4 s = texture(uNoise, (p - flow * (a - 0.5) * period) * scale);
  vec4 t = texture(uNoise, (p - flow * (b - 0.5) * period) * scale + vec2(0.37, 0.61));
  float w = abs(a - 0.5) * 2.0;
  return mix(s, t, w);
}

void main() {
  vec2 uv = vWorld.xz / WORLD;
  float bed = texture(uBed, uv).r;
  float depth = vWorld.y - bed;
  if (depth <= 0.002) discard;
  // The fall draws the gap at the cliff.
  if (vWorld.x > uLip && vWorld.x < uLip + uGrid.z) discard;
  // A wall of water between two levels is not a surface.
  vec3 flat_ = cross(dFdx(vWorld), dFdy(vWorld));
  if (abs(flat_.y) < 0.4 * length(flat_) && depth > 1.5 && abs(vWorld.x - uLip) < 5.0) discard;

  vec2 flow = vFlow.xy;
  float speed = length(flow);
  float mud = clamp(vFlow.w, 0.0, 1.0);
  vec2 p = vWorld.xz;
  // Ripples: swell from the flow, with finer ones on top.
  vec4 w1 = riding(p, flow, 0.19, 1.7, 0.0);
  vec4 w2 = riding(p, flow, 0.53, 1.1, 0.23);
  vec4 w3 = texture(uNoise, p * 0.31 + vec2(uTime * 0.012, uTime * 0.009));
  vec4 w4 = texture(uNoise, p * 0.87 - vec2(uTime * 0.019, -uTime * 0.014));
  float racing = smoothstep(0.25, 4.0, speed);
  vec2 slope = (w1.rg - 0.5) * (0.06 + 0.5 * racing) + (w2.rg - 0.5) * (0.04 + 0.42 * racing)
    + (w3.rg - 0.5) * 0.11 + (w4.rg - 0.5) * 0.085;
  slope *= smoothstep(0.0, 0.15, depth);
  vec3 surface = vNormal;
  if (uFine > 0.5) {
    // Waves as small as one cell of the fine grid.
    vec2 cell = vec2(uGrid.z) / WORLD;
    float here_ = texture(uState, uv).r;
    float he = texture(uState, uv + vec2(cell.x, 0.0)).r, hw = texture(uState, uv - vec2(cell.x, 0.0)).r;
    float hn = texture(uState, uv + vec2(0.0, cell.y)).r, hs = texture(uState, uv - vec2(0.0, cell.y)).r;
    if (min(min(he, hw), min(hn, hs)) > 0.02 && here_ > 0.02) {
      float sx = texture(uBed, uv + vec2(cell.x, 0.0)).r + he - texture(uBed, uv - vec2(cell.x, 0.0)).r - hw;
      float sz = texture(uBed, uv + vec2(0.0, cell.y)).r + hn - texture(uBed, uv - vec2(0.0, cell.y)).r - hs;
      surface = normalize(vec3(-clamp(sx / (2.0 * uGrid.z), -1.2, 1.2), 1.0, -clamp(sz / (2.0 * uGrid.z), -1.2, 1.2)));
    }
    // Finer ripples than the noise of the other qualities.
    slope += (riding(p, flow, 1.6, 0.8, 0.35).rg - 0.5) * (0.03 + 0.22 * racing) * smoothstep(0.0, 0.15, depth);
  }
  vec3 n = normalize(surface + vec3(-slope.x, 0.0, -slope.y));

  vec3 to = uEye - vWorld;
  float dist = length(to);
  vec3 view = to / dist;
  vec2 screen = gl_FragCoord.xy / uScreen;
  float here = away(gl_FragCoord.z);
  vec2 bend = screen + n.xz * vec2(0.9, -0.9) * min(depth, 0.8) / max(here, 3.0) * 0.5;
  float behind = away(texture(uDepth, bend).r);
  if (behind < here) { bend = screen; behind = away(texture(uDepth, screen).r); }
  float thick = clamp(behind - here, 0.0, 30.0) * 0.6 + depth * 0.7;

  float shadow = sunlight(vWorld, vec3(0.0, 1.0, 0.0));
  vec3 light = SUN_COLOR * max(uSun.y, 0.0) * (0.35 + 0.65 * shadow) + vec3(0.34, 0.46, 0.68);
  vec3 absorb = mix(vec3(0.55, 0.17, 0.13), vec3(0.75, 1.05, 1.7), mud);
  // Extremo keeps the bed in sight through shallow water.
  if (uFine > 0.5) absorb *= 0.6;
  vec3 scatter = mix(vec3(0.010, 0.072, 0.078), vec3(0.055, 0.033, 0.015), mud);
  // New water: still muddy, and dry ground within reach of it.
  float young = uFine > 0.5 ? smoothstep(0.55, 0.95, mud) * (1.0 - smoothstep(0.2, 0.3, texture(uExtra, uv).g)) : 0.0;
  float lead = 0.0;
  if (young > 0.0 && speed > 0.45) {
    vec2 dir = flow / speed;
    // The width of the break changes from place to place.
    float reach = mix(0.15, 1.3, smoothstep(0.32, 0.66, texture(uNoise, p * 0.23).a));
    float far_ = 1.0 - smoothstep(0.003, 0.05, texture(uState, (p + dir * reach) / WORLD).r);
    float near_ = 1.0 - smoothstep(0.003, 0.05, texture(uState, (p + dir * reach * 0.45) / WORLD).r);
    lead = (far_ * 0.55 + near_ * 0.45) * smoothstep(0.45, 1.5, speed) * young;
  }
  absorb = mix(absorb, vec3(2.4, 3.2, 4.6), young);
  float deep = smoothstep(0.45, 1.4, depth) * (1.0 - mud);
  absorb *= 1.0 + deep * 1.6;
  scatter = mix(scatter, vec3(0.008, 0.05, 0.078), deep);
  vec3 through = exp(-absorb * thick);
  vec3 body = texture(uScene, bend).rgb * through + scatter * light * (1.0 - through);
  body = mix(body, vec3(0.105, 0.056, 0.019) * light, young * 0.8);

  vec3 r = reflect(-view, n);
  r.y = max(r.y, 0.02);
  vec3 sky = skyColor(normalize(r), 1.0 - mud * 0.5);
  if (uReflect == 1) {
    // Banks and trees in the water, found on the screen.
    float t = 0.35;
    for (int i = 0; i < 28; i++) {
      vec3 at = vWorld + r * t;
      vec4 clip = uViewProj * vec4(at, 1.0);
      vec3 s = clip.xyz / clip.w * 0.5 + 0.5;
      if (clip.w <= 0.0 || s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0) break;
      float seen = away(texture(uDepth, s.xy).r);
      if (seen < clip.w && clip.w - seen < 0.7 + t * 0.12) {
        float edge = smoothstep(0.0, 0.08, min(min(s.x, 1.0 - s.x), 1.0 - s.y));
        sky = mix(sky, texture(uScene, s.xy).rgb, edge);
        break;
      }
      t *= 1.17;
      t += 0.12;
    }
  } else {
    sky *= mix(0.45, 1.0, smoothstep(0.02, 0.3, r.y));
  }
  float fresnel = 0.025 + 0.975 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
  vec3 c = mix(body, sky, fresnel);
  c = mix(c, sky, young * 0.07);
  c += SUN_COLOR * pow(max(dot(r, uSun), 0.0), 380.0) * 3.5 * shadow * (1.0 - mud * 0.6);

  // Foam: a torn lace that the flow carries, denser where the water broke.
  float foam = clamp(vFlow.z, 0.0, 1.0);
  float shore = (1.0 - smoothstep(0.012, 0.07, depth)) * smoothstep(0.6, 2.2, speed);
  foam = max(foam, shore * 0.4 * (1.0 - young));
  foam *= 0.25 + 0.75 * smoothstep(0.02, 0.22, depth);
  if (uFine > 0.5) foam *= 0.82;
  if (foam > 0.04) {
    // Torn patches: layered noise pushed around by more noise, with a little lace at their rims.
    vec2 q = p + (riding(p, flow, 0.14, 2.3, 0.55).rg - 0.5) * 2.4;
    float patches = riding(q, flow, 0.21, 1.9, 0.4).a * 0.55 + riding(q, flow, 0.83, 1.3, 0.1).a * 0.45;
    float grain = riding(q, flow, 2.7, 0.9, 0.7).a;
    float lace = riding(q, flow, 0.47, 1.6, 0.85).b;
    float torn = (patches - 0.47) * 2.3 + (grain - 0.47) * 0.8 + (lace - 0.4) * 0.35 + 0.5;
    float cover = smoothstep(1.08 - foam * 0.86, 1.48 - foam * 0.78, torn);
    cover *= 0.42 + 0.45 * smoothstep(0.1, 0.9, foam) + 0.3 * (grain - 0.5);
    if (uFine > 0.5) {
      // Bubbles that only a fine picture can hold.
      float bubbles = riding(q, flow, 5.5, 0.7, 0.2).b * 0.6 + riding(q, flow, 2.6, 1.1, 0.65).b * 0.4;
      cover *= 0.45 + smoothstep(0.25, 0.75, bubbles) * 0.95;
      cover = min(cover, 1.0) * smoothstep(0.08, 0.5, foam) * 0.9;
    }
    vec3 white = mix(vec3(0.83, 0.87, 0.88), vec3(0.62, 0.55, 0.43), mud * 0.8);
    white *= (SUN_COLOR * (0.22 + 0.2 * max(dot(n, uSun), 0.0)) * (0.3 + 0.7 * shadow) + vec3(0.28, 0.34, 0.45)) * (0.82 + 0.3 * grain);
    // Thin foam is half water.
    if (uFine > 0.5) white *= 1.12;
    c = mix(c, white, uFine > 0.5 ? cover * (0.6 + 0.4 * cover) : cover);
  }
  if (lead > 0.0) {
    // A broken line of foam along the edge that advances.
    float froth = riding(p, flow, 1.3, 0.9, 0.3).a * 0.6 + riding(p, flow, 4.1, 0.7, 0.8).b * 0.4;
    float line = min(lead * 1.25, 1.0) * smoothstep(0.36, 0.64, froth);
    c = mix(c, vec3(0.66, 0.61, 0.52) * (SUN_COLOR * (0.2 + 0.2 * shadow) + vec3(0.28, 0.34, 0.45)), line * 0.85);
  }
  c = haze(c, vWorld);
  // The edge thins into the ground, unevenly.
  float edge = smoothstep(0.004, mix(0.04 + 0.13 * texture(uNoise, p * 0.73).a, 0.05, young), depth);
  c = mix(texture(uScene, screen).rgb, c, edge);
  color = vec4(c, 1.0);
}`;

const FALL_VS = `${HEAD}${FRAME}
layout(location = 0) in vec4 aPoint; // x, y, z, flow
out vec3 vWorld;
out vec2 vSheet;
uniform float uRows;
void main() {
  float segment = float(gl_VertexID % 17) / 16.0;
  vWorld = aPoint.xyz;
  vSheet = vec2(aPoint.w, segment);
  float ragged = texture(uNoise, vec2(aPoint.z * 0.31, segment * 0.6 - uTime * 0.9)).a - 0.5;
  vWorld.x += ragged * segment * 1.3;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

const FALL_FS = `${HEAD}${FRAME}${SKY}${SHADOW}
in vec3 vWorld;
in vec2 vSheet;
out vec4 color;
void main() {
  float flow = vSheet.x, t = vSheet.y;
  if (flow < 0.004) discard;
  // Time since the water left the lip makes the streaks stretch as they fall.
  float age = t * 1.2;
  float born = uTime - age;
  float a = texture(uNoise, vec2(vWorld.z * 0.42, born * 0.55)).a;
  float b = texture(uNoise, vec2(vWorld.z * 1.37 + 0.3, born * 1.3)).b;
  float body = smoothstep(0.0, 0.12, flow);
  float strands = texture(uNoise, vec2(vWorld.z * 2.3 + a * 0.2, born * 0.22)).a;
  float torn = a * 0.75 + b * 0.35 - 0.55 + (1.0 - t) * 0.45 + body * 0.35 - 0.25 + (strands - 0.47) * 1.3;
  float alpha = smoothstep(-0.05, 0.45, torn) * mix(0.45, 0.88, body) * smoothstep(0.004, 0.03, flow);
  float white = clamp(t * 1.1 + b * 0.6 - 0.35 + (strands - 0.47) * 2.0, 0.0, 1.0);
  vec3 lit = vec3(0.34, 0.46, 0.68) + SUN_COLOR * 0.33 * (0.4 + 0.6 * sunlight(vWorld, vec3(1.0, 0.0, 0.0)));
  vec3 c = mix(vec3(0.07, 0.19, 0.21) + vec3(0.25) * pow(b, 3.0), vec3(0.74, 0.8, 0.84), white) * lit * (0.78 + 0.45 * strands);
  color = vec4(haze(c, vWorld), alpha * (uFine > 0.5 ? 0.6 : 1.0));
}`;

const DROP_VS = `${HEAD}${FRAME}
layout(location = 0) in vec4 aPlace; // x, y, z, size
layout(location = 1) in vec4 aMove;  // velocity, kind + life
out vec2 vQuad;
out float vKind, vLife, vDistance, vSeed;
out vec3 vWorld;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 2 ? 1.0 : -1.0, gl_VertexID >= 2 ? 1.0 : -1.0);
  float kind = floor(aMove.w);
  vLife = fract(aMove.w);
  vKind = kind;
  vec3 to = uEye - aPlace.xyz;
  vec3 view = normalize(to);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), view));
  vec3 up = cross(view, right);
  // Close to the eye a drop would read as a flake.
  float size = aPlace.w * clamp(length(to) / 22.0, 0.3, 1.0);
  vec3 along = up * size, across = right * size;
  if (kind == 3.0) {
    // A leaf lies flat on the water.
    float a = aMove.y;
    across = vec3(cos(a), 0.0, sin(a)) * aPlace.w;
    along = vec3(-sin(a), 0.0, cos(a)) * aPlace.w * 0.6;
  } else if (kind != 1.0) {
    // Fast water reads as a streak along its path.
    vec3 motion = aMove.xyz - view * dot(aMove.xyz, view);
    float speed = length(motion);
    if (speed > 0.3) {
      vec3 dir = motion / speed;
      along = dir * (size + speed * (kind == 2.0 ? 0.04 : 0.012) * clamp(length(to) / 22.0, 0.4, 1.0));
      across = normalize(cross(dir, view)) * size;
    }
  }
  vWorld = aPlace.xyz + across * corner.x + along * corner.y;
  vQuad = corner;
  vDistance = length(to);
  vSeed = kind == 3.0 ? fract(aPlace.w * 97.0) : float(gl_InstanceID % 997) / 997.0;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

const DROP_FS = `${HEAD}${FRAME}
in vec2 vQuad;
in float vKind, vLife, vDistance, vSeed;
in vec3 vWorld;
out vec4 color;
uniform sampler2D uDepth;
uniform vec2 uScreen, uNearFar;
uniform float uThin;
void main() {
  float r = dot(vQuad, vQuad);
  if (r > 1.0) discard;
  float z = texture(uDepth, gl_FragCoord.xy / uScreen).r * 2.0 - 1.0;
  float behind = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
  float soft = clamp((behind - 1.0 / gl_FragCoord.w) * (vKind == 1.0 ? 0.9 : 5.0), 0.0, 1.0);
  float a;
  vec3 c = vec3(0.86, 0.9, 0.93) * (0.55 + max(uSun.y, 0.0) * 0.6);
  if (vKind == 3.0) {
    // Pointed at both ends, with a rib.
    if (abs(vQuad.y) > (1.0 - vQuad.x * vQuad.x) * 0.95) discard;
    vec3 leaf = vSeed < 0.4 ? vec3(0.42, 0.27, 0.03) : vSeed < 0.7 ? vec3(0.13, 0.19, 0.025) : vec3(0.27, 0.085, 0.02);
    leaf *= (0.85 + max(uSun.y, 0.0) * 1.6) * (abs(vQuad.y) < 0.08 ? 0.65 : 1.0);
    color = vec4(leaf, 1.0) * smoothstep(0.0, 0.08, vLife);
    return;
  }
  if (vKind == 1.0) {
    float puff = texture(uNoise, vQuad * 0.23 + vWorld.xz * 0.11).a;
    a = (1.0 - r) * (1.0 - r) * 0.1 * smoothstep(0.0, 0.5, vLife) * smoothstep(1.0, 0.8, vLife) * (0.35 + 1.3 * puff);
  } else if (vKind == 2.0) {
    a = (1.0 - r) * 0.26;
  } else {
    a = (1.0 - r) * 0.42 * smoothstep(0.0, 0.25, vLife);
  }
  a *= soft * clamp(vDistance * 0.35 - 0.3, 0.0, 1.0) * (1.0 - uThin);
  // No two drops catch the light alike.
  c *= 0.8 + 0.35 * fract(vSeed * 7.31);
  color = vec4(c * a, a);
}`;

const SHADERS = {
  solid: [SOLID_VS, SOLID_FS],
  shadow: [SOLID_VS, `${HEAD}
void main() {}`],
  sky: [FULL_VS, `${HEAD}${FRAME}${SKY}
in vec2 vUv;
out vec4 color;
uniform vec3 uRight, uUp, uForward;
uniform vec2 uTan;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  vec3 d = normalize(uForward + uRight * p.x * uTan.x + uUp * p.y * uTan.y);
  vec3 c = skyColor(d, 1.0);
  // Two far ridges around the valley.
  float round = atan(d.z, d.x);
  for (int k = 0; k < 2; k++) {
    float h = (k == 0 ? 0.19 : 0.11) * texture(uNoise, vec2(round * (0.31 + float(k) * 0.22), 0.2 + float(k) * 0.43)).a - (k == 0 ? 0.0 : 0.015);
    float cover = smoothstep(h + 0.003, h - 0.003, d.y);
    vec3 ridge = mix(vec3(0.20, 0.29, 0.42), vec3(0.10, 0.15, 0.17), float(k));
    ridge = mix(ridge, vec3(0.55, 0.63, 0.72), 0.45 - 0.2 * float(k) + smoothstep(h, h - 0.2, d.y) * 0.3);
    c = mix(c, ridge, cover);
  }
  color = vec4(c, 1.0);
}`],
  water: [WATER_VS, WATER_FS],
  fall: [FALL_VS, FALL_FS],
  drops: [DROP_VS, DROP_FS],
  post: [FULL_VS, `${HEAD}
in vec2 vUv;
out vec4 color;
uniform sampler2D uScene;
void main() {
  vec3 c = texture(uScene, vUv).rgb * 0.68;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.08);
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.28;
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(c, 1.0);
}`],
};
