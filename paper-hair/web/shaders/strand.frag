#version 300 es
// Marschner's R, TT and TRT lobes in the approximation of Karis (2016), with a multiple
// scattering term driven by the deep opacity map, after the idea of dual scattering.
precision highp float;
//#include shadow

in vec3 v_position;
in vec3 v_tangent;
in vec3 v_normal;
in float v_along;
in float v_coverage;
in float v_random;
in float v_soft;

uniform vec3 u_eye;
uniform vec3 u_key;
uniform vec3 u_color;
uniform vec3 u_headPosition;
uniform mat3 u_headRotation;

out vec4 color;

const vec3 RIM = vec3(0.6247, 0.4165, -0.6604);
const vec3 FILL = vec3(0.8083, 0.1155, 0.5774);

float bell(float x, float width) { return exp(-0.5 * x * x / (width * width)) / (2.5066 * width); }

float fresnel(float c) {
  float f = 1.0 - clamp(c, 0.0, 1.0);
  float f2 = f * f;
  return 0.0465 + 0.9535 * f2 * f2 * f;
}

vec3 lobes(vec3 t, vec3 light, vec3 view, vec3 albedo, float transmit, float rough) {
  float sinL = clamp(dot(t, light), -0.999, 0.999);
  float sinV = clamp(dot(t, view), -0.999, 0.999);
  float cosL = sqrt(1.0 - sinL * sinL);
  float cosD = sqrt(0.5 + 0.5 * (cosL * sqrt(1.0 - sinV * sinV) + sinL * sinV));
  vec3 lp = light - t * sinL;
  vec3 vp = view - t * sinV;
  float cosPhi = dot(lp, vp) * inversesqrt(dot(lp, lp) * dot(vp, vp) + 1e-5);
  float cosHalf = sqrt(clamp(0.5 + 0.5 * cosPhi, 0.0, 1.0));
  float sum = sinL + sinV;
  const float shift = 0.055;

  // R: the white highlight of the cuticle.
  float r = bell(sum + 2.0 * shift, rough) * 0.25 * cosHalf * fresnel(sqrt(clamp(0.5 + 0.5 * dot(light, view), 0.0, 1.0)));
  // TT: through the fiber, the glow against the light.
  float eta = 1.19 / cosD + 0.36 * cosD;
  float h = cosHalf * (1.0 + (0.6 - 0.8 * cosPhi) / eta);
  float ft = fresnel(cosD * sqrt(clamp(1.0 - h * h, 0.0, 1.0)));
  vec3 tt = bell(sum - shift, rough * 0.6) * exp(-3.65 * cosPhi - 3.98) * (1.0 - ft) * (1.0 - ft)
    * pow(albedo, vec3(0.5 * sqrt(max(1.0 - h * h / (eta * eta), 0.0)) / cosD));
  // TRT: the second highlight, in the color of the hair and shifted to the other side.
  float f = fresnel(cosD * 0.5);
  vec3 trt = bell(sum - 4.0 * shift, rough * 1.9) * exp(17.0 * cosPhi - 16.78) * (1.0 - f) * (1.0 - f) * f * pow(albedo, vec3(0.8 / cosD)) * 24.0;
  // Dark hair keeps a soft highlight, or the white lobe reads as gray hair.
  float gloss = 0.75 + 0.95 * smoothstep(0.0, 0.2, albedo.r);
  return (vec3(r) * gloss + tt * transmit + trt) * cosL;
}

void main() {
  // Alpha to coverage turns this into samples; the dither hides its few levels.
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)) + v_random * 7.0));
  float alpha = clamp(v_coverage + (dither - 0.5) * 0.12, 0.0, 1.0);
  if (alpha < 0.02) discard;

  vec3 t = normalize(v_tangent);
  vec3 view = normalize(u_eye - v_position);
  vec3 albedo = u_color * (0.82 + 0.36 * v_random);
  albedo *= mix(0.72, 1.08, smoothstep(0.0, 0.55, v_along));
  float rough = 0.085 + 0.05 * v_random + 0.13 * v_soft;

  // The normal of the whole head of hair, for the soft terms.
  vec3 out_dir = normalize(v_position - (u_headPosition + u_headRotation * vec3(0.0, -0.02, -0.01)));
  vec3 volume = normalize(out_dir - t * dot(out_dir, t) + vec3(1e-5));

  float depth = opticalDepth(v_position + u_key * 0.002);
  float solid = solidShadow(v_position, 0.006);
  float direct = exp(-0.16 * depth) * solid;
  float wrap = clamp((dot(volume, u_key) + 0.5) / 1.5, 0.0, 1.0);
  float facing = 0.25 + 0.75 * wrap;

  vec3 key = vec3(3.3, 3.05, 2.8);
  // Wide lobes light far more of the flying hair than narrow ones, so they shine less.
  float shine = 1.0 - 0.35 * v_soft;
  vec3 c = key * lobes(t, u_key, view, albedo, 0.8, rough) * direct * facing * shine;
  // Light scattered forward by the strands above reaches here already in the color of the hair.
  vec3 forward = pow(max(albedo, vec3(0.004)), vec3(0.20)) ;
  vec3 scattered = sqrt(albedo) * mix(vec3(1.0), forward, clamp(depth * 0.12, 0.0, 1.0)) * exp(-0.055 * depth) * solid;
  float kajiya = sqrt(max(1.0 - dot(t, u_key) * dot(t, u_key), 0.0));
  c += key * albedo * scattered * (0.10 + 0.20 * kajiya) * facing;

  // Fill and ambient, darker inside the mass and at the roots.
  float inside = mix(0.45, 1.0, exp(-0.07 * depth)) * mix(0.55, 1.0, smoothstep(0.0, 0.35, v_along));
  c += vec3(0.55, 0.62, 0.80) * 0.55 * lobes(t, FILL, view, albedo, 0.5, rough * 1.4) * inside;
  vec3 sky = mix(vec3(0.20, 0.16, 0.13), vec3(0.55, 0.58, 0.66), volume.y * 0.5 + 0.5);
  c += albedo * sky * inside * (0.55 + 0.45 * sqrt(max(1.0 - dot(t, view) * dot(t, view), 0.0)));

  // The rim light from behind draws the shape of the hair.
  float edge = clamp(1.0 - abs(dot(volume, view)), 0.0, 1.0);
  c += vec3(1.10, 0.92, 0.80) * 2.6 * lobes(t, RIM, view, albedo, 1.0, rough * 1.2) * mix(0.25, 1.0, edge) * inside * shine;

  color = vec4(c, alpha);
}
