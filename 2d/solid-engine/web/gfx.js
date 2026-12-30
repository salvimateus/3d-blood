// WebGL2 renderer: a procedural background, and instanced streams of shapes, meshes, lines and sprites.
/* global THEME */

const COMMON = `#version 300 es
precision highp float;
uniform vec4 uCam; // x, y, half height, aspect
uniform float uTime;
vec3 rgb(float c) { return vec3(floor(c / 65536.0), mod(floor(c / 256.0), 256.0), mod(c, 256.0)) / 255.0; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.13 + 7.1) * 0.3 + noise(p * 4.7 + 1.7) * 0.15; }
vec4 view(vec2 world) { return vec4((world - uCam.xy) / vec2(uCam.z * uCam.w, uCam.z), 0.0, 1.0); }
`;

const BG_VS = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const bgFs = (body) => `${COMMON}
in vec2 vUv; out vec4 frag;
// World point of a layer that follows the camera by \`depth\` (1 is the plane of the action).
vec2 layer(float depth) { return (vUv - 0.5) * 2.0 * vec2(uCam.z * uCam.w, uCam.z) / mix(1.0, depth, 0.6) + vec2(uCam.x * depth, mix(uCam.y, uCam.y * depth + 6.0 * (1.0 - depth), 0.7)); }
${body}
void main() { vec3 c = background(); c += (hash(gl_FragCoord.xy) - 0.5) / 255.0; frag = vec4(c, 1.0); }`;

const SHAPE_VS = `${COMMON}
layout(location=0) in vec4 a0; // x, y, angle, kind
layout(location=1) in vec4 a1; // hx, hy, radius, material
layout(location=2) in vec4 a2; // colour, points, seed, glow
layout(location=3) in vec4 a3; // accent, shadow, round, alpha
layout(location=4) in vec4 a4; layout(location=5) in vec4 a5; layout(location=6) in vec4 a6; layout(location=7) in vec4 a7;
uniform float uShadow;
out vec2 vLocal; flat out vec4 vInfo; flat out vec4 vLook; flat out vec4 vStyle; flat out vec4 vP[4]; flat out vec2 vRot;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float pad = 0.06 + uShadow * 0.35 + a2.w * 0.6;
  vec2 half_ = a1.xy + pad;
  vec2 local = corner * half_;
  float c = cos(a0.z), s = sin(a0.z);
  vec2 world = a0.xy + mat2(c, s, -s, c) * local + vec2(0.45, -0.5) * uShadow * a3.y;
  vLocal = local; vInfo = vec4(a0.w, a1.xy, a1.w); vLook = a2; vStyle = a3; vRot = vec2(c, s);
  vP[0] = a4; vP[1] = a5; vP[2] = a6; vP[3] = a7;
  gl_Position = uShadow > 0.5 && a3.y <= 0.0 ? vec4(2.0, 2.0, 0.0, 1.0) : view(world);
}`;

const SHAPE_FS = `${COMMON}
in vec2 vLocal; flat in vec4 vInfo; flat in vec4 vLook; flat in vec4 vStyle; flat in vec4 vP[4]; flat in vec2 vRot;
uniform float uShadow;
out vec4 frag;
vec2 point(int i) { vec4 q = vP[i >> 1]; return (i & 1) == 0 ? q.xy : q.zw; }
float sdPolygon(vec2 p, int n) {
  vec2 v0 = point(0); float d = dot(p - v0, p - v0); float s = 1.0;
  vec2 vj = point(n - 1);
  for (int i = 0; i < n; i++) {
    vec2 vi = point(i);
    vec2 e = vj - vi, w = p - vi;
    vec2 b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= vi.y, p.y < vj.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
    vj = vi;
  }
  return s * sqrt(d);
}
void main() {
  int kind = int(vInfo.x + 0.5);
  vec2 h = vInfo.yz;
  float d;
  if (kind == 0) { float r = min(vStyle.z, min(h.x, h.y)); vec2 q = abs(vLocal) - h + r; d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  else if (kind == 1) d = length(vLocal) - h.x;
  else d = sdPolygon(vLocal, int(vLook.y + 0.5));
  float aa = fwidth(d) * 0.75 + 1e-5;
  if (uShadow > 0.5) {
    float a = smoothstep(0.3, -0.2, d) * 0.3 * min(vStyle.y * 2.0, 1.0) * vStyle.w;
    frag = vec4(0.02, 0.01, 0.06, 1.0) * a; return;
  }
  float inside = smoothstep(aa, -aa, d);
  float glow = vLook.w;
  if (inside <= 0.0 && glow <= 0.0) discard;
  int m = int(vInfo.w + 0.5);
  vec3 base = rgb(vLook.x), accent = rgb(vStyle.x);
  float alpha = vStyle.w;
  vec2 uv = vLocal + vLook.z * 37.0;
  bool wide = h.x >= h.y;
  vec2 grain = wide ? uv : uv.yx;
  float bevel = 0.09, shine = 0.0;
  if (m == 0) { base *= 0.86 + 0.28 * fbm(uv * 5.0); base *= 1.0 - 0.18 * step(0.82, noise(uv * 19.0)); }
  else if (m == 1) { vec2 b = uv / vec2(0.46, 0.22); b.x += 0.5 * mod(floor(b.y), 2.0);
    vec2 f = fract(b); float mortar = max(step(f.x, 0.07), step(f.y, 0.13));
    base = mix(base * (0.8 + 0.4 * hash(floor(b) + vLook.z)), accent, mortar * 0.75) * (0.9 + 0.2 * noise(uv * 14.0)); }
  else if (m == 2) { float g = noise(vec2(grain.x * 1.3, grain.y * 17.0)) + 0.5 * noise(vec2(grain.x * 4.0, grain.y * 41.0));
    base *= 0.74 + 0.36 * g; vec2 k = vec2(grain.x * 0.9, grain.y * 3.0); base *= 1.0 - 0.3 * smoothstep(0.16, 0.0, length(fract(k) - 0.5)) * step(0.7, hash(floor(k))); }
  else if (m == 3) { float streak = smoothstep(0.75, 1.0, noise(vec2((uv.x + uv.y) * 2.4, 0.3))) + 0.5 * smoothstep(0.8, 1.0, noise(vec2((uv.x + uv.y) * 7.0, 4.0)));
    base = base * 0.85 + streak * 0.5; alpha *= 0.5 + 0.35 * streak + 0.35 * smoothstep(-0.07, 0.0, d); bevel = 0.05; shine = 0.6; }
  else if (m == 4) { base *= 0.82 + 0.3 * noise(vec2(grain.x * 2.0, grain.y * 60.0));
    vec2 q = abs(vLocal) - (h - 0.11); float rivet = smoothstep(0.045, 0.03, length(q)); base += rivet * 0.28; shine = 0.5; }
  else if (m == 5) { vec2 g = uv * 3.2; vec2 i = floor(g), f = fract(g); float md = 9.0, id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); vec2 c = o + vec2(hash(i + o), hash(i + o + 7.3)) - f; float l = dot(c, c); if (l < md) { md = l; id = hash(i + o + 3.1); } }
    base *= 0.78 + 0.34 * id + 0.12 * noise(uv * 21.0); }
  else if (m == 6) { base *= 0.85 + 0.2 * noise(uv * 30.0); }
  else if (m == 7) { base = mix(base, vec3(0.95, 0.99, 1.0), smoothstep(0.6, 0.95, fbm(uv * 4.0))); alpha *= 0.82; shine = 0.7; }
  else if (m == 8) { float band = step(abs(grain.x - vLook.z * 37.0), min(h.x, h.y) * 0.45);
    base = mix(base, accent, band); base *= 0.85 + 0.25 * step(0.5, fract(grain.y * 6.0)) * (1.0 - band); shine = 0.25; }
  else if (m == 9) { float top = vLocal.y - h.y; vec3 soil = base * (0.7 + 0.45 * fbm(uv * 2.3)) * (1.0 - 0.45 * smoothstep(0.0, -2.5, top));
    float blade = smoothstep(-0.28 - 0.14 * noise(vec2(uv.x * 9.0, 1.0)), -0.2, top);
    base = mix(soil, accent * (0.75 + 0.5 * noise(uv * 11.0)), blade); bevel = 0.0; }
  else if (m == 10) { base *= 0.94 + 0.12 * fbm(uv * 3.0); base *= 1.0 + 0.16 * (vLocal.y / max(h.y, 0.01)); }
  else if (m == 11) { base *= 0.84 + 0.16 * step(0.5, fract(uv.x * 14.0)) + 0.1 * step(0.5, fract(uv.y * 14.0)); }
  else if (m == 13) { float r = length(vLocal / max(h, vec2(0.01))); base = mix(vec3(1.0), base, smoothstep(0.0, 0.8, r)); bevel = 0.0; }
  else if (m == 14) { base *= 0.95 + 0.08 * noise(uv * 26.0); shine = 0.8; base *= 1.0 + 0.22 * (vLocal.y / max(h.y, 0.01)); bevel = 0.12; }
  else if (m == 15) { vec2 q = fract(vLocal / max(h, vec2(0.01)) * 1.0 + 0.5); float frame_ = step(0.06, abs(q.x - 0.5)) * step(0.06, abs(q.y - 0.5));
    base = mix(accent, base * (1.1 - 0.35 * vLocal.y / max(h.y, 0.01)), frame_); bevel = 0.04; }
  else if (m == 16) { base *= 0.97 + 0.05 * fbm(uv * 2.0); base = mix(base, accent, 0.35 * smoothstep(-0.5, 0.0, d)); bevel = 0.0; }
  else if (m == 17) { bevel = 0.0; }
  // Light from above and left, from the gradient of the distance, turned into the world.
  vec2 g = vec2(dFdx(d), dFdy(d));
  float gl = length(g);
  if (gl > 0.0) g /= gl;
  float facing = dot(g, normalize(vec2(-0.55, 0.83)));
  float edge = bevel > 0.0 ? smoothstep(-bevel, 0.0, d) : 0.0;
  vec3 color = base * (1.0 + edge * facing * 0.55) * (1.0 - edge * edge * 0.18);
  color += shine * pow(max(0.0, 1.0 - abs(dot(vLocal / max(h, vec2(0.01)), vec2(0.55, 0.5)) - 0.35) * 3.2), 3.0) * 0.22;
  // A thin dark outline separates neighbours of one material.
  if (m != 9 && m != 13 && m != 3 && m != 17) color *= 1.0 - 0.42 * smoothstep(-0.028, -0.008, d);
  if (m == 13) color *= 1.25;
  vec4 body = vec4(color, 1.0) * inside * alpha;
  if (glow > 0.0) { float halo = exp(-max(d, 0.0) * 6.0) * glow * (1.0 - inside); body += vec4(base * halo, halo * 0.25); }
  frag = body;
}`;

const MESH_VS = `${COMMON}
layout(location=0) in vec2 aPos; layout(location=1) in vec2 aUv; layout(location=2) in float aEdge; layout(location=3) in float aColor; layout(location=4) in float aMat;
uniform float uShadow;
out vec2 vUv; out float vEdge; flat out float vColor; flat out float vMat; out vec2 vWorld;
void main() { vUv = aUv; vEdge = aEdge; vColor = aColor; vMat = aMat; vWorld = aPos; gl_Position = view(aPos + vec2(0.45, -0.5) * uShadow * 0.5); }`;

const MESH_FS = `${COMMON}
in vec2 vUv; in float vEdge; flat in float vColor; flat in float vMat; in vec2 vWorld;
uniform float uShadow; out vec4 frag;
void main() {
  int m = int(vMat + 0.5);
  if (uShadow > 0.5) { if (m >= 20) discard; frag = vec4(0.02, 0.01, 0.06, 1.0) * 0.22; return; }
  vec3 base = rgb(vColor);
  float alpha = 1.0;
  float e = vEdge;
  if (m == 12) {
    float rim = smoothstep(0.45, 1.0, e);
    vec3 color = base * (0.82 + 0.3 * fbm(vUv * 2.2)) ;
    color = mix(color, base * 1.5 + 0.12, rim * 0.75);
    float gloss = smoothstep(0.62, 0.9, noise(vUv * 1.7 + 3.0)) * (1.0 - rim);
    color += gloss * 0.22 + smoothstep(0.86, 0.94, e) * smoothstep(1.0, 0.95, e) * 0.35;
    float bubble = smoothstep(0.16, 0.1, abs(length(fract(vUv * 2.6) - 0.5) - 0.12)) * step(0.82, hash(floor(vUv * 2.6)));
    color += bubble * 0.25;
    alpha = 0.78 + 0.2 * rim;
    frag = vec4(color, 1.0) * alpha; return;
  }
  if (m == 20 || m == 21) {
    // e is the depth under the surface, in metres.
    vec2 w = vUv;
    float warp = fbm(w * 0.9) * 0.45;
    float layer = floor((e + warp) * 2.3);
    vec3 color = base * (0.86 + 0.28 * hash(vec2(layer, m))) * (0.88 + 0.24 * fbm(w * 7.0));
    color *= 1.0 - 0.14 * smoothstep(0.82, 1.0, fract((e + warp) * 2.3));
    vec2 cell = w * (m == 20 ? vec2(5.2, 7.0) : vec2(1.5, 2.4)) + vec2(warp, fbm(w * 2.0) * 0.5) + (m == 20 ? vec2(noise(w * 19.0), noise(w * 17.0 + 5.0)) * 0.42 : vec2(0.0));
    vec2 i = floor(cell), f = fract(cell);
    float d1 = 8.0, d2 = 8.0, id = 0.0; vec2 to = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y); vec2 c = o + 0.15 + 0.7 * vec2(hash(i + o), hash(i + o + 7.3)) - f;
      float l = length(c);
      if (l < d1) { d2 = d1; d1 = l; id = hash(i + o + 3.1); to = c; } else if (l < d2) d2 = l;
    }
    if (m == 20) {
      float stone = step(0.86, id) * smoothstep(0.2 + 0.2 * hash(vec2(id, 9.0)), 0.16 + 0.16 * hash(vec2(id, 9.0)), d1);
      vec3 pebble = mix(vec3(0.55, 0.5, 0.48), vec3(0.72, 0.6, 0.46), hash(vec2(id, 2.0))) * (0.75 + 0.45 * clamp(to.y * 2.0 - to.x + 0.5, 0.0, 1.0));
      color = mix(color, pebble, stone * smoothstep(0.08, 0.35, e));
      float root = abs(fbm(vec2(w.x * 3.2 + fbm(w * 1.7) * 2.0, w.y * 0.9)) - 0.5);
      color = mix(color, vec3(0.62, 0.45, 0.3), smoothstep(0.012, 0.002, root) * smoothstep(0.9, 0.2, e) * 0.55);
      color *= 1.0 - 0.28 * smoothstep(0.16, 0.0, abs(e - 0.14));
      color = mix(color, vec3(0.42, 0.52, 0.22) * (0.8 + 0.5 * noise(w * 40.0)), smoothstep(0.1, 0.03, e + noise(vec2(w.x * 22.0, 0.0)) * 0.05));
    } else {
      float edge = smoothstep(0.1, 0.02, d2 - d1);
      color *= (0.9 + 0.3 * clamp(to.y * 1.4 - to.x * 0.7 + 0.4, 0.0, 1.0)) * (1.0 - edge * 0.4);
      color += vec3(1.0, 0.75, 0.55) * smoothstep(0.07, 0.0, e) * 0.28;
      color = mix(color, vec3(0.35, 0.45, 0.25), smoothstep(0.55, 0.75, fbm(w * 4.0)) * smoothstep(0.35, 0.0, e) * 0.6);
    }
    color *= mix(1.0, 0.45, smoothstep(0.3, 4.0, e));
    frag = vec4(color, 1.0); return;
  }
  if (m == 16) { base = mix(base * vec3(0.93, 0.78, 0.76), base * (1.0 + 0.06 * fbm(vUv * 3.0)), smoothstep(0.0, 0.75, 1.0 - e)); frag = vec4(base, 1.0); return; }
  if (m == 11) { base *= 0.82 + 0.18 * step(0.5, fract(vUv.x * 9.0)) + 0.1 * noise(vUv * 30.0); base *= 0.75 + 0.45 * e; }
  else base *= 0.85 + 0.2 * fbm(vUv * 4.0) + 0.2 * e;
  frag = vec4(base, 1.0) * alpha;
}`;

const LINE_VS = `${COMMON}
layout(location=0) in vec4 aEnds; layout(location=1) in vec4 aLook; // wa, wb, colour, material
uniform float uShadow;
out vec2 vP; flat out vec2 vLen; flat out vec2 vW; flat out vec2 vLook; flat out vec2 vDir;
void main() {
  vec2 a = aEnds.xy, b = aEnds.zw;
  vec2 e = b - a; float l = length(e); vec2 dir = l > 1e-5 ? e / l : vec2(1, 0); vec2 nor = vec2(-dir.y, dir.x);
  int material = int(aLook.w + 0.5);
  float w = max(aLook.x, aLook.y);
  float px = uCam.z * 2.0 / 1080.0;
  float pad = w + px * 1.5 + (material == 2 ? w * 3.0 : 0.0);
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1) * 2.0 - 1.0);
  float along = mix(-pad, l + pad, c.x);
  vec2 world = a + dir * along + nor * c.y * pad + vec2(0.45, -0.5) * uShadow * 0.4;
  vP = vec2(along, c.y * pad); vLen = vec2(l, px); vW = aLook.xy; vLook = aLook.zw; vDir = dir;
  gl_Position = uShadow > 0.5 && material >= 2 && material != 3 ? vec4(2.0, 2.0, 0.0, 1.0) : view(world);
}`;

const LINE_FS = `${COMMON}
in vec2 vP; flat in vec2 vLen; flat in vec2 vW; flat in vec2 vLook; flat in vec2 vDir;
uniform float uShadow; out vec4 frag;
void main() {
  float t = clamp(vP.x / max(vLen.x, 1e-5), 0.0, 1.0);
  float w = mix(vW.x, vW.y, t);
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen.x), vP.y));
  int m = int(vLook.y + 0.5);
  float aa = vLen.y;
  float cover = smoothstep(w + aa, w - aa * 0.5, d);
  if (uShadow > 0.5) { frag = vec4(0.02, 0.01, 0.06, 1.0) * cover * 0.22; return; }
  vec3 base = rgb(vLook.x);
  if (m == 2) { float g = exp(-d * d / (w * w + 1e-5) * 0.8); frag = vec4(base * g, 0.0); return; }
  if (cover <= 0.0) discard;
  vec2 nor = vec2(-vDir.y, vDir.x);
  float side = vP.y / max(w, 1e-4);
  float lit = dot(nor, normalize(vec2(-0.55, 0.83))) * side;
  vec3 color = base;
  if (m == 0) color = base * (0.78 + 0.5 * lit + 0.22 * (1.0 - side * side));
  else if (m == 3) color = base * (0.7 + 0.35 * lit + 0.3 * step(0.5, fract((vP.x + vP.y * 0.8) * 9.0)));
  else if (m == 4) { float sheen = pow(max(0.0, 1.0 - abs(abs(dot(vDir, normalize(vec2(0.6, 0.8)))) - 0.35) * 2.2), 3.0); color = base * (0.85 + 0.25 * lit) + vec3(1.0, 0.86, 0.66) * sheen * 0.22; }
  frag = vec4(color, 1.0) * cover;
}`;

const FX_VS = `${COMMON}
layout(location=0) in vec4 aA; // x, y, size, angle
layout(location=1) in vec4 aB; // colour, alpha, kind, stretch
out vec2 vQ; flat out vec3 vLook;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float c = cos(aA.w), s = sin(aA.w);
  vec2 local = q * aA.z * vec2(aB.w, 1.0);
  vQ = q; vLook = aB.xyz;
  gl_Position = view(aA.xy + mat2(c, s, -s, c) * local);
}`;

const FX_FS = `${COMMON}
in vec2 vQ; flat in vec3 vLook; out vec4 frag;
void main() {
  vec3 color = rgb(vLook.x); float a = vLook.y; int k = int(vLook.z + 0.5);
  float r = length(vQ);
  if (k == 0) { a *= smoothstep(1.0, 0.7, r); frag = vec4(color * a, a); }
  else if (k == 1) { float g = max(0.0, 1.0 - r); frag = vec4(color * g * g * a, 0.0); }
  else if (k == 2) { float n = fbm(vQ * 2.2 + uTime * 0.2 + vLook.x); a *= smoothstep(1.0, 0.15, r + (n - 0.5) * 0.7) * smoothstep(1.0, 0.55, r) * 0.55; frag = vec4(color * (0.85 + 0.3 * n - vQ.y * 0.12) * a, a); }
  else if (k == 3) { a *= step(abs(vQ.x) * 0.8 + vQ.y * 0.9, 0.55) * step(-0.6, vQ.y + vQ.x * 0.4); frag = vec4((color + 0.25 * step(0.2, vQ.x - vQ.y)) * a, a * 0.85); }
  else if (k == 4) { float g = max(0.0, 1.0 - r); frag = vec4((color * g + vec3(g * g * g)) * a, 0.0); }
  else { float g = exp(-pow((r - 0.85) * 12.0, 2.0)) * a; frag = vec4(color * g, g * 0.5); }
}`;

// Strands: smooth curves through the simulated points, several fine hairs around each one.
const HAIR_CHILDREN = 6, HAIR_POINTS = 16, HAIR_PIECES = 4;
const HAIR_VS = `${COMMON}
uniform sampler2D uHair; uniform float uBase; uniform float uPixel; uniform vec3 uHead; uniform float uDim;
out vec4 vColor; out float vSide;
vec4 at(int i, int k) { return texelFetch(uHair, ivec2(i, k), 0); }
void main() {
  int strand = int(uBase) + gl_InstanceID / ${HAIR_CHILDREN};
  int child = gl_InstanceID % ${HAIR_CHILDREN};
  float id = float(strand * ${HAIR_CHILDREN} + child);
  float h1 = hash(vec2(id, 1.3)), h2 = hash(vec2(id, 7.9)), h3 = hash(vec2(id, 4.1));
  vec4 first = at(0, strand);
  int alive = int(first.z + 0.5) % 100;
  float fine = first.z > 99.5 ? 1.0 : 0.0;
  float last = float(alive - 1) * (0.9 + 0.1 * h2);
  float s = float(gl_VertexID >> 1) / ${HAIR_PIECES}.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float c = min(s, last);
  int i = min(int(c), alive - 2);
  float f = c - float(i);
  vec2 p0 = at(max(i - 1, 0), strand).xy, p1 = at(i, strand).xy, p2 = at(i + 1, strand).xy, p3 = at(min(i + 2, alive - 1), strand).xy;
  vec2 a = -p0 + p2, b = 2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3, d = -p0 + 3.0 * p1 - 3.0 * p2 + p3;
  vec2 p = 0.5 * (2.0 * p1 + a * f + b * f * f + d * f * f * f);
  vec2 tangent = normalize(a + 2.0 * b * f + 3.0 * d * f * f + vec2(1e-5));
  vec2 normal = vec2(-tangent.y, tangent.x);
  float u = c / float(${HAIR_POINTS - 1});
  float lock = (h1 - 0.5) * 0.17 * (0.2 + sin(3.14159 * min(u, 1.0))) * (1.0 - 0.6 * fine);
  p += normal * (lock + 0.012 * sin(s * 2.3 + h3 * 6.3) * (1.0 - fine));
  float along = clamp(c / max(last, 1.0), 0.0, 1.0);
  float tip = 1.0 - 0.45 * smoothstep(0.5, 1.0, along);
  float width = uPixel * 1.05 * tip * (s > last ? 0.0 : 1.0) * (1.0 - 0.4 * fine) * (0.3 + 0.7 * smoothstep(0.0, 1.2, c));
  vec3 base = rgb(first.w);
  float tone = (0.66 + 0.55 * h3) * mix(0.72, 1.12, smoothstep(0.0, 0.55, u)) * uDim;
  vec3 H = normalize(vec3(-0.42, 0.72, 0.55));
  float th = dot(tangent, H.xy) + (h2 - 0.5) * 0.18;
  float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 90.0);
  vec2 local = p - uHead.xy;
  float ring = exp(-pow((length(local) - 1.86 + (h2 - 0.5) * 0.2) / 0.17, 2.0)) * smoothstep(0.1, 0.9, dot(normalize(local), vec2(-0.1, 1.0)));
  float fall = exp(-pow((local.y + 2.5 + 0.16 * sin(local.x * 4.0) + (h2 - 0.5) * 0.3) / 0.3, 2.0));
  vec3 shine = mix(base * 2.2, vec3(1.0, 0.86, 0.66), 0.4);
  vec3 color = base * tone + shine * (spec * 0.1 + ring * 0.34 + fall * 0.17) * uDim * (0.4 + 0.9 * h1);
  vColor = vec4(color, 0.94 * smoothstep(0.0, 0.9, c + 0.15) * (1.0 - 0.72 * smoothstep(0.65, 1.0, along)) * (1.0 - 0.4 * fine));
  vSide = side;
  gl_Position = view(p + normal * side * width);
}`;
const HAIR_FS = `${COMMON}
in vec4 vColor; in float vSide; out vec4 frag;
void main() { float a = vColor.a * (1.0 - smoothstep(0.35, 1.0, abs(vSide))); frag = vec4(vColor.rgb * a, a); }`;

const PAINT_VS = `${COMMON}
uniform vec4 uBox; uniform vec3 uPose; out vec2 vUv;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 local = mix(uBox.xy, uBox.zw, q);
  float c = cos(uPose.z), s = sin(uPose.z);
  vUv = q;
  gl_Position = view(uPose.xy + mat2(c, s, -s, c) * local);
}`;
const PAINT_FS = `${COMMON}
uniform sampler2D uImage; in vec2 vUv; out vec4 frag;
void main() { frag = texture(uImage, vec2(vUv.x, 1.0 - vUv.y)); }`;

// Painted parts laid from one point to another.
const PART_VS = `${COMMON}
layout(location=0) in vec4 aA; // part, ax, ay, bx
layout(location=1) in vec4 aB; // by, side, light, alpha
uniform vec4 uRect[32]; uniform vec4 uEnds[32]; uniform vec2 uAtlas;
out vec2 vUv; flat out vec2 vLook;
void main() {
  int id = int(aA.x + 0.5);
  vec4 rect = uRect[id], ends = uEnds[id];
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 px = rect.xy + q * rect.zw;
  vec2 pa = rect.xy + ends.xy, pb = rect.xy + ends.zw;
  vec2 pd = pb - pa; float pl = length(pd); vec2 pu = pd / pl, pn = vec2(-pu.y, pu.x);
  vec2 wa = aA.yz, wb = vec2(aA.w, aB.x);
  vec2 wd = wb - wa; float wl = length(wd); vec2 wu = wd / max(wl, 1e-5), wn = vec2(-wu.y, wu.x);
  float along = dot(px - pa, pu) / pl * wl;
  // Across: metres for each pixel; the image has y down and the world y up.
  float across = -dot(px - pa, pn) * aB.y;
  vUv = px / uAtlas; vLook = aB.zw;
  gl_Position = view(wa + wu * along + wn * across);
}`;
const PART_FS = `${COMMON}
uniform sampler2D uImage; in vec2 vUv; flat in vec2 vLook; out vec4 frag;
void main() { vec4 c = texture(uImage, vUv) * vLook.y; c.rgb *= vLook.x; if (c.a < 0.01) discard; frag = c; }`;

// eslint-disable-next-line no-unused-vars
function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('WebGL2 is not available');

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, cam: gl.getUniformLocation(p, 'uCam'), time: gl.getUniformLocation(p, 'uTime'), shadow: gl.getUniformLocation(p, 'uShadow') };
  }

  // A stream: one buffer with a fixed layout, per instance or per vertex.
  function stream(sizes, divisor) {
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((a, b) => a + b, 0);
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(i, divisor);
      offset += size;
    });
    gl.bindVertexArray(null);
    return { vao, buffer, stride, count: 0 };
  }
  const upload = (s, data) => {
    s.count = data.length / s.stride;
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
  };

  const programs = {
    bg: program(BG_VS, bgFs(THEME.background)),
    shape: program(SHAPE_VS, SHAPE_FS),
    mesh: program(MESH_VS, MESH_FS),
    line: program(LINE_VS, LINE_FS),
    fx: program(FX_VS, FX_FS),
  };
  const eight = [4, 4, 4, 4, 4, 4, 4, 4];
  const streams = {
    back: stream(eight, 1), shapes: stream(eight, 1), front: stream(eight, 1),
    backLines: stream([4, 4], 1), lines: stream([4, 4], 1),
    mesh: stream([2, 2, 1, 1, 1], 0), fx: stream([4, 4], 1),
  };
  const empty = gl.createVertexArray();
  let parts = null;
  const atlas = THEME.atlas?.();
  if (atlas) {
    const pr = program(PART_VS, PART_FS);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    parts = { pr, texture, stream: stream([4, 4], 1) };
    gl.useProgram(pr.p);
    gl.uniform4fv(gl.getUniformLocation(pr.p, 'uRect'), atlas.parts.flatMap((p) => p.rect));
    gl.uniform4fv(gl.getUniformLocation(pr.p, 'uEnds'), atlas.parts.flatMap((p) => p.ends));
    gl.uniform2f(gl.getUniformLocation(pr.p, 'uAtlas'), atlas.canvas.width, atlas.canvas.height);
  }
  // Painted layers of a game (a character), and its strands.
  const scene = THEME.scene?.();
  let hair = null;
  let paint = null;
  if (scene) {
    paint = { pr: program(PAINT_VS, PAINT_FS), layers: {} };
    paint.box = gl.getUniformLocation(paint.pr.p, 'uBox');
    paint.pose = gl.getUniformLocation(paint.pr.p, 'uPose');
    for (const [name, layer] of Object.entries(scene.layers)) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer.canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      paint.layers[name] = { texture, box: layer.box };
    }
    const pr = program(HAIR_VS, HAIR_FS);
    hair = { pr, texture: gl.createTexture(), strands: 0 };
    for (const name of ['uHair', 'uBase', 'uPixel', 'uHead', 'uDim']) hair[name] = gl.getUniformLocation(pr.p, name);
    gl.bindTexture(gl.TEXTURE_2D, hair.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  function painted(name, pose) {
    const layer = paint.layers[name];
    use(paint.pr);
    gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    gl.uniform4f(paint.box, ...layer.box);
    gl.uniform3f(paint.pose, ...pose);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function strands(from, to, head, dim) {
    if (to <= from) return;
    use(hair.pr);
    gl.bindTexture(gl.TEXTURE_2D, hair.texture);
    gl.uniform1f(hair.uBase, from);
    gl.uniform1f(hair.uPixel, (2 * cam[2]) / canvas.height);
    gl.uniform3f(hair.uHead, ...head);
    gl.uniform1f(hair.uDim, dim);
    gl.bindVertexArray(empty);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, ((HAIR_POINTS - 1) * HAIR_PIECES + 1) * 2, (to - from) * HAIR_CHILDREN);
  }
  let cam = [0, 5, 10, 16 / 9];
  let time = 0;

  function use(pr, shadow = 0) {
    gl.useProgram(pr.p);
    gl.uniform4f(pr.cam, ...cam);
    gl.uniform1f(pr.time, time);
    if (pr.shadow) gl.uniform1f(pr.shadow, shadow);
  }
  function draw(pr, s, shadow) {
    if (!s.count) return;
    use(pr, shadow);
    gl.bindVertexArray(s.vao);
    if (s === streams.mesh) gl.drawArrays(gl.TRIANGLES, 0, s.count);
    else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.count);
  }

  return {
    resize() {
      const scale = Math.min(window.devicePixelRatio || 1, Math.sqrt((1920 * 1080) / Math.max(innerWidth * innerHeight, 1)) * 1);
      const ratio = Math.min(Math.max(scale, 1), window.devicePixelRatio || 1);
      const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    },
    render(frame, fresh) {
      if (fresh) for (const name of Object.keys(streams)) upload(streams[name], frame[name]);
      if (fresh && parts) upload(parts.stream, frame.sprites);
      if (fresh && hair && frame.hair.length) {
        hair.strands = frame.hair.length / (HAIR_POINTS * 4);
        gl.bindTexture(gl.TEXTURE_2D, hair.texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, HAIR_POINTS, hair.strands, 0, gl.RGBA, gl.FLOAT, frame.hair);
      }
      const c = frame.camera;
      cam = [c[0], c[1], c[2], c[3]];
      time = c[4];
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      use(programs.bg);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      draw(programs.shape, streams.back);
      draw(programs.line, streams.backLines);
      if (scene) {
        const s = scene.pose(frame.hud);
        strands(0, s.back, s.head, 0.62);
        for (const name of s.faces) painted(name, s.head);
        painted('body', s.body);
        strands(s.back, hair.strands, s.head, 1.0);
      }
      draw(programs.shape, streams.shapes, 1);
      draw(programs.mesh, streams.mesh, 1);
      draw(programs.line, streams.lines, 1);
      draw(programs.shape, streams.shapes);
      draw(programs.mesh, streams.mesh);
      draw(programs.line, streams.lines);
      if (parts && parts.stream.count) {
        use(parts.pr);
        gl.bindTexture(gl.TEXTURE_2D, parts.texture);
        gl.bindVertexArray(parts.stream.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, parts.stream.count);
      }
      // The lines of a walker that belong over its painted parts.
      draw(programs.shape, streams.front);
      draw(programs.fx, streams.fx);
      gl.bindVertexArray(null);
    },
  };
}
