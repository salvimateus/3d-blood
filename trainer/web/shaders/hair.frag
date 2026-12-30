//#include common
//#include light

in vec3 v_tangent;
in vec3 v_position;
in vec3 v_scalp;
in vec4 v_light;
in float v_along;
in float v_alpha;
in float v_seed;
flat in int v_kind;
in vec4 v_head_light;
out vec4 color;

// Marschner in brief: the longitudinal lobes R, TT and TRT, each a bell around its own shifted angle.
float bell(float x, float width) {
  return exp(-x * x / (2.0 * width * width)) / (2.5066 * width);
}

vec3 strand(vec3 t, vec3 light, vec3 view, vec3 pigment) {
  float sin_i = clamp(dot(t, light), -1.0, 1.0);
  float sin_r = clamp(dot(t, view), -1.0, 1.0);
  float half_angle = 0.5 * (asin(sin_i) + asin(sin_r));
  float cos_i = sqrt(1.0 - sin_i * sin_i);
  vec3 li = light - t * sin_i;
  vec3 vi = view - t * sin_r;
  float phi = dot(li, vi) / max(length(li) * length(vi), 1e-4);
  float r = bell(half_angle + 0.07, 0.12) * 0.25 * sqrt(max(0.5 + 0.5 * phi, 0.0));
  float tt = bell(half_angle - 0.035, 0.08) * max(-phi, 0.0) * 0.35;
  float trt = bell(half_angle - 0.11, 0.20) * 0.22;
  return (vec3(r * 0.035) + tt * pigment * 2.0 + trt * pigment * 1.6) * cos_i;
}

void main() {
  vec3 t = normalize(v_tangent);
  vec3 view = normalize(EYE - v_position);
  vec3 pigment = v_kind == 1 ? vec3(0.022, 0.012, 0.008) : v_kind == 2 ? vec3(0.036, 0.021, 0.013) : v_kind == 3 ? vec3(0.008, 0.005, 0.004) : vec3(0.038, 0.020, 0.011);
  pigment *= 0.70 + 0.75 * v_seed;
  float shade = shadowed(v_light) * (v_kind == 0 ? mix(0.25, 1.0, underHair(v_head_light, 0.012)) : 1.0);
  // Self shadow: deep near the scalp, and on the side of the head that turns away from the light.
  float depth = v_kind >= 2 ? 1.0 : mix(0.30, 1.0, smoothstep(0.0, 0.75, v_along));
  float facing = clamp(dot(v_scalp, KEY) * 0.7 + 0.45, 0.0, 1.0);
  vec3 key = vec3(1.0, 0.94, 0.86) * 2.35;
  float diffuse = sqrt(max(1.0 - pow(dot(t, KEY), 2.0), 0.0));
  // Short hairs catch no bright rim: only the head hair takes the full lobes.
  float gloss = v_kind == 0 ? 1.0 : 0.15;
  vec3 c = key * (strand(t, KEY, view, pigment) * gloss + pigment * diffuse * 0.40) * facing * mix(0.25, 1.0, shade) * depth;
  c += vec3(0.75, 0.85, 1.05) * 0.7 * gloss * strand(t, RIM, view, pigment) * depth;
  vec3 ambient = mix(vec3(0.24, 0.21, 0.19), vec3(0.42, 0.48, 0.58), v_scalp.y * 0.5 + 0.5);
  c += pigment * ambient * 1.5 * depth;
  color = vec4(tone(c), v_alpha);
}
