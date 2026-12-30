uniform sampler2DShadow shadowMap;

float shadow(vec3 p) {
  vec4 q = LIGHT * vec4(p, 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  s.z -= 0.0022;
  float t = 1.0 / float(textureSize(shadowMap, 0).x);
  float sum = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      sum += texture(shadowMap, s + vec3(vec2(x, y) * t * 1.6, 0.0));
  return sum / 9.0;
}

vec3 light(vec3 albedo, vec3 n, vec3 p, float open, float wrap) {
  float direct = max(0.0, (dot(n, SUN) + wrap) / (1.0 + wrap)) * shadow(p + n * 0.03);
  vec3 ambient = mix(BOUNCE, SKY, n.y * 0.5 + 0.5) * 0.62;
  return albedo * (SUN_COLOR * direct + ambient * open);
}
