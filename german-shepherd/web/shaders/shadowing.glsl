uniform highp sampler2DShadow u_shadow;

// Share of the key light that reaches a point of the scene.
float sunlight(vec3 p, float bias, float spread) {
  vec4 clip = LIGHT_PROJECTION * vec4(p, 1.0);
  vec3 c = clip.xyz * 0.5 + 0.5;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0) return 1.0;
  float turn = hash13(floor(p * 700.0)) * 6.28;
  float sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = turn + float(i) * 2.4;
    float r = sqrt((float(i) + 0.5) / 6.0) * spread;
    sum += texture(u_shadow, vec3(c.xy + vec2(cos(a), sin(a)) * r, c.z - bias));
  }
  return sum / 6.0;
}
