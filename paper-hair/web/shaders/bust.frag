#version 300 es
// The satin mannequin, with its closed eyes, brows and lips painted in rest space.
precision highp float;
//#include shadow

in vec3 v_position;
in vec3 v_normal;
in vec3 v_rest;
in vec2 v_data;
uniform vec3 u_eye;
uniform vec3 u_key;
uniform vec3 u_color;
uniform float u_part; // x of the parting, below -1 for none
out vec4 color;

const vec3 RIM = vec3(0.6247, 0.4165, -0.6604);
const vec3 FILL = vec3(0.8083, 0.1155, 0.5774);

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 n = vec4(0.0, 57.0, 113.0, 170.0) + dot(i, vec3(1.0, 57.0, 113.0));
  vec4 a = fract(sin(n) * 43758.5453), b = fract(sin(n + 1.0) * 43758.5453);
  vec4 m = mix(a, b, f.x);
  return mix(mix(m.x, m.y, f.y), mix(m.z, m.w, f.y), f.z);
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  vec3 q = v_rest;
  float ax = abs(q.x);
  float front = smoothstep(0.045, 0.065, q.z);

  vec3 albedo = vec3(0.52, 0.385, 0.310);
  float rough = 0.44;
  float wood = smoothstep(-0.3372, -0.3395, q.y);

  // Blush on the cheeks.
  vec2 cheek = vec2(ax - 0.037, q.y + 0.030);
  albedo = mix(albedo, vec3(0.55, 0.29, 0.25), 0.30 * front * exp(-dot(cheek, cheek) / 0.00022));
  // Lips.
  vec2 lip = vec2(q.x / 0.0188, (q.y + 0.0556 - q.x * q.x * 3.0) / 0.0098);
  float lips = smoothstep(1.05, 0.80, length(lip)) * front;
  albedo = mix(albedo, vec3(0.40, 0.170, 0.145), lips * 0.75);
  rough = mix(rough, 0.24, lips);
  albedo *= 1.0 - 0.42 * lips * exp(-pow((q.y + 0.0556 - q.x * q.x * 3.0) / 0.0008, 2.0));
  // Closed eyes: the lash line and short lashes under it.
  float span = smoothstep(0.0195, 0.0130, abs(ax - 0.0298)) * front;
  float lid = -0.0048 + (ax - 0.0295) * (ax - 0.0295) * 17.0;
  float line = exp(-pow((q.y - lid) / 0.00075, 2.0)) * span;
  float under = q.y - lid;
  float lashes = smoothstep(0.0, -0.0006, under) * smoothstep(-0.0042, -0.0010, under)
    * smoothstep(0.55, 0.95, noise(vec3((ax + (lid - q.y) * (ax - 0.026) * 14.0) * 1500.0, 0.0, 0.0))) * span;
  albedo = mix(albedo, vec3(0.045, 0.022, 0.016), clamp(line + lashes * 0.85, 0.0, 1.0));
  float crease = 0.0052 + (ax - 0.0295) * (ax - 0.0295) * -9.0;
  albedo *= 1.0 - 0.13 * exp(-pow((q.y - crease) / 0.0016, 2.0)) * span;
  // Brows: fine hairs in the color of the hair.
  float t = (ax - 0.011) / 0.043;
  float arch = 0.0172 + 0.0052 * sin(clamp(t * 0.85, 0.0, 1.0) * 3.14159) - 0.0015 * t;
  float thick = mix(0.0027, 0.0007, clamp(t, 0.0, 1.0));
  float brow = smoothstep(0.0, 0.12, t) * smoothstep(1.02, 0.80, t) * front * exp(-pow((q.y - arch) / thick, 2.0));
  brow *= 0.55 + 0.45 * noise(vec3(ax * 900.0 - q.y * 500.0, q.y * 2400.0, 0.0));
  albedo = mix(albedo, u_color * 0.55 + vec3(0.02, 0.012, 0.008), clamp(brow * 1.25, 0.0, 0.92));
  // The skin under the hair takes its color, so that no scalp glows through.
  // Its edge is stippled like follicles, never a line.
  float grain = noise(q * 1300.0);
  float scalp = smoothstep(0.10, 0.90, v_data.y + (grain - 0.5) * 0.65 * (1.0 - v_data.y));
  albedo = mix(albedo, u_color * 0.40 + vec3(0.006, 0.004, 0.003), scalp * 0.96);
  rough = mix(rough, 0.55, scalp);
  // The skin shows in the parting.
  if (u_part > -1.0) {
    float wobble = (noise(q * 420.0) - 0.5) * 0.0016;
    float line = exp(-pow((q.x - u_part + wobble) / 0.0012, 2.0)) * smoothstep(0.050, 0.075, q.y) * smoothstep(-0.040, -0.010, q.z);
    albedo = mix(albedo, vec3(0.30, 0.200, 0.160), line * 0.55 * scalp * (0.6 + 0.4 * grain));
  }
  // The turned wooden stand.
  float rings = noise(vec3(q.x * 60.0, q.y * 700.0, q.z * 60.0));
  albedo = mix(albedo, mix(vec3(0.085, 0.040, 0.018), vec3(0.150, 0.075, 0.032), rings), wood);
  rough = mix(rough, 0.22, wood);

  float depth = opticalDepth(v_position + n * 0.004);
  // A grazing surface needs more bias, or it shades itself in rings.
  float solid = solidShadow(v_position + n * 0.0035, mix(0.008, 0.0025, clamp(dot(n, u_key), 0.0, 1.0)));
  float lit = smoothstep(0.02, 0.32, dot(n, u_key));
  // Where the body itself stands in the light, the hair behind it casts nothing more.
  // On the smooth shoulders the opacity layers would draw rings, so they count for little there.
  float hairShade = mix(1.0, exp(-0.20 * depth), solid * lit * mix(0.12, 1.0, smoothstep(-0.210, -0.130, q.y)));
  // Where the light only grazes the surface the shadow map cannot tell: the wrap light does it.
  solid = mix(0.55, solid, lit);
  // Soft studio light: no shadow of the face is ever black.
  float shadow = mix(0.22, 1.0, solid) * hairShade;
  float ao = v_data.x * mix(0.62, 1.0, hairShade);

  vec3 key = vec3(2.35, 2.18, 2.0);
  float diffuse = clamp((dot(n, u_key) + 0.25) / 1.25, 0.0, 1.0);
  // Soft red light under the surface near the shadow edge.
  vec3 sss = mix(vec3(1.0), vec3(1.0, 0.62, 0.50), (1.0 - diffuse) * (1.0 - wood));
  vec3 c = albedo * key * diffuse * shadow * sss * 0.62;
  c += albedo * vec3(0.42, 0.50, 0.68) * clamp(dot(n, FILL) * 0.5 + 0.5, 0.0, 1.0) * 0.36 * ao;
  c += albedo * mix(vec3(0.20, 0.14, 0.11), vec3(0.45, 0.46, 0.50), n.y * 0.5 + 0.5) * 0.55 * ao;

  vec3 h = normalize(u_key + view);
  float power = 2.0 / (rough * rough * rough * rough) - 2.0;
  float spec = pow(max(dot(n, h), 0.0), power) * (power + 2.0) / 8.0;
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(view, h), 0.0), 5.0);
  c += key * spec * fres * max(dot(n, u_key), 0.0) * shadow * (1.0 - v_data.y * 0.8);
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.5) * clamp(dot(n, RIM) * 0.8 + 0.4, 0.0, 1.0);
  c += vec3(1.0, 0.80, 0.66) * rim * 0.75 * ao;

  color = vec4(c, 1.0);
}
