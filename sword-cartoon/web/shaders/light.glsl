uniform highp sampler2DShadow u_shadow;

// Soft shadow of the key light: 1 is lit.
float shadow(vec4 at) {
  vec3 p = at.xyz / at.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  vec2 texel = 2.2 / vec2(textureSize(u_shadow, 0));
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) sum += texture(u_shadow, vec3(p.xy + vec2(x, y) * texel, p.z - 0.0022));
  }
  return sum / 9.0;
}
