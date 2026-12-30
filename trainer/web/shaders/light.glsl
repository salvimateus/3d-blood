uniform highp sampler2DShadow u_shadow;

uniform highp sampler2DShadow u_locks;

// The share of the key light that the hair lets through.
float underHair(vec4 light, float bias) {
  vec3 p = light.xyz / light.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(u_locks, 0));
  float sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * 5.0;
    float a = float(i) * 2.39996;
    sum += texture(u_locks, vec3(p.xy + vec2(cos(a), sin(a)) * r * texel, p.z - bias));
  }
  return sum / 12.0;
}

float shadowed(vec4 light) {
  vec3 p = light.xyz / light.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(u_shadow, 0));
  // A turned disc of samples gives a soft edge.
  float angle = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * 3.6;
    float a = float(i) * 2.39996 + angle;
    sum += texture(u_shadow, vec3(p.xy + vec2(cos(a), sin(a)) * r * texel, p.z - 0.0016));
  }
  return sum / 12.0;
}
