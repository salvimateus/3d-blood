//#include common

layout(location = 0) in vec4 a_root;  // root, kind: 0 follows guides, 1 is rigid on a bone
layout(location = 1) in vec4 a_first; // guide ids and length scale, or the strand axis and its bone
layout(location = 2) in vec4 a_second; // guide weights, or the bend; seed
layout(location = 3) in vec4 a_look;  // width, color, clump

uniform vec4 u_bones[106];
uniform highp sampler2D u_guides;
uniform float u_pixel; // size of one pixel at a distance of 1

out vec3 v_tangent;
out vec3 v_position;
out vec3 v_scalp;
out vec4 v_light;
out float v_along;
out float v_alpha;
out float v_seed;
out vec4 v_head_light;
flat out int v_kind;
// 1 while the hair is drawn into its own shadow map.
uniform float u_shadowing;

const int POINTS = 12;
const float SEGMENTS = 7.0;
const vec3 SKULL = vec3(0.0, 1.728, -0.008);

vec3 turn(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

vec3 carried(int bone, vec3 p) {
  vec4 real = u_bones[bone * 2];
  vec4 dual = u_bones[bone * 2 + 1];
  return turn(real, p) + 2.0 * (real.w * dual.xyz - dual.w * real.xyz + cross(real.xyz, dual.xyz));
}

vec3 guide(int id, float t) {
  float at = t * float(POINTS - 1);
  int k = min(int(at), POINTS - 2);
  vec3 a = texelFetch(u_guides, ivec2(k, id), 0).xyz;
  vec3 b = texelFetch(u_guides, ivec2(k + 1, id), 0).xyz;
  return mix(a, b, at - float(k));
}

vec3 point(float t) {
  float seed = a_second.w;
  if (a_root.w < 0.5) {
    vec3 root = carried(4, a_root.xyz);
    vec3 offset = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      int id = int(a_first[i]);
      offset += (guide(id, t) - guide(id, 0.0)) * a_second[i];
    }
    int lead = int(a_first.x);
    // Clumps: the tips gather around the nearest guide.
    vec3 clumped = guide(lead, t) - root;
    offset = mix(offset * a_first.w, clumped, a_look.z * t * t);
    vec3 noise = fract(seed * vec3(17.31, 41.73, 93.17)) - 0.5;
    offset += turn(u_bones[8], noise * 0.0022 * t + 0.0007 * sin(t * 9.0 + seed * 40.0) * noise.zxy);
    return root + offset;
  }
  vec3 rest = a_root.xyz + faceMove(a_root.xyz) + a_first.xyz * t + a_second.xyz * t * t;
  return carried(int(a_first.w), rest);
}

void main() {
  float t = float(gl_VertexID / 2) / SEGMENTS;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  vec3 p = point(t);
  vec3 ahead = point(min(t + 1.0 / SEGMENTS, 1.0));
  vec3 behind = point(max(t - 1.0 / SEGMENTS, 0.0));
  vec3 tangent = normalize(ahead - behind + vec3(1e-7));
  vec3 to_eye = EYE - p;
  float distance = length(to_eye);
  vec3 across = normalize(cross(tangent, to_eye));
  float width = a_look.x * (1.0 - 0.75 * t * t);
  // A strand thinner than a pixel stays one pixel wide and covers only part of it.
  float least = u_shadowing > 0.5 ? 0.00022 : u_pixel * distance * 0.42;
  // Far away each sample must still count, or the hair turns into a haze.
  float cover = width / least;
  float kept = a_look.y < 0.5 ? min(cover * 6.0, 0.9) : a_look.y < 2.5 ? min(cover * 2.5, 0.55) : 0.0;
  v_alpha = clamp(max(cover * 1.25, kept), 0.0, 1.0) * (1.0 - smoothstep(0.86, 1.0, t) * 0.25);
  if (u_shadowing > 0.5) across = normalize(cross(tangent, KEY));
  p += across * side * max(width, least);
  v_position = p;
  v_tangent = tangent;
  v_scalp = normalize(p - carried(4, SKULL));
  v_along = t;
  v_seed = a_second.w;
  v_kind = int(a_look.y + 0.5);
  v_light = LIGHT * vec4(p + v_scalp * 0.012, 1.0);
  v_head_light = HEAD_LIGHT * vec4(p, 1.0);
  gl_Position = u_shadowing > 0.5 ? v_head_light : VIEW * vec4(p, 1.0);
}
