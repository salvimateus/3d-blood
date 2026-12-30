// Hair light: soft wrap, shadow by depth in the coat, two Kajiya-Kay lobes and a translucent rim.
vec3 shade_fur(vec3 albedo, vec3 n, vec3 comb, vec3 view, vec3 world, float h, float ao, int part, float shade) {
  // Roots are darker and warmer, tips catch the light.
  float depth = mix(0.62, 1.10, pow(h, 0.7));
  vec3 base = mix(albedo * albedo * 0.5 + albedo * 0.5, albedo, smoothstep(0.0, 0.55, h));
  base = mix(base, base * 1.12 + 0.025, smoothstep(0.6, 1.0, h));
  float occlusion = mix(0.45, 1.0, ao);
  bool limb = part >= 2 && part <= 5;
  // Legs and paws take a soft frontal light, so that white never turns gray when raised.
  vec3 lamp = limb ? normalize(n + vec3(0.0, 0.45, 0.65)) : n;
  if (limb) occlusion = mix(0.85, 1.0, ao);
  // The big head shades the chest and the legs under it.
  if (part != 1 && !limb) {
    vec3 d = (world - u[8].xyz - vec3(0.0, -0.22, -0.02)) * vec3(0.85, 1.5, 1.0);
    occlusion *= 1.0 - 0.20 * smoothstep(0.66, 0.30, length(d));
  }
  vec3 lit = base * diffuse_light(lamp) * depth * occlusion;

  vec3 tangent = normalize(n * 0.55 + comb * 0.8 + vec3(0.0, -0.15, 0.0));
  vec3 halfway = normalize(KEY + view);
  float first = dot(normalize(tangent + n * (0.18 + shade * 0.1)), halfway);
  float second = dot(normalize(tangent - n * 0.22), halfway);
  float facing = clamp(dot(n, KEY) + 0.35, 0.0, 1.0);
  lit += KEY_COLOR * pow(sqrt(1.0 - first * first), 90.0) * 0.085 * facing * h * occlusion;
  lit += albedo * pow(sqrt(1.0 - second * second), 22.0) * 0.20 * facing * h * occlusion;

  float edge = 1.0 - clamp(dot(n, view), 0.0, 1.0);
  float rim = pow(edge, 2.6) * smoothstep(-0.75, 0.6, dot(n, normalize(vec3(0.45, 0.75, -0.25))) + 0.1);
  lit += RIM_COLOR * (albedo * 0.7 + 0.22) * rim * h * 0.72 * mix(0.5, 1.0, ao);
  return lit;
}
