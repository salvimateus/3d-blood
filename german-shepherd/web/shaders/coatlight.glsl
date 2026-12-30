// Color of one hair. Black passes into tan through gray-brown hairs, and `streak` runs along the
// direction of the coat, so that a border is a band of mixed hairs and never a scatter of specks.
vec3 hair_color(vec3 tan_color, float black, float streak, float seed) {
  float v = clamp(black * 1.30 - 0.15 + (streak - 0.5) * 1.0 * (1.0 - abs(black * 2.0 - 1.0) * 0.7), 0.0, 1.0);
  vec3 tan_hair = tan_color * (0.90 + 0.22 * seed);
  vec3 gray_brown = mix(tan_color * 0.30, vec3(0.050, 0.034, 0.024), 0.55) * (0.85 + 0.35 * seed);
  vec3 black_hair = u[12].rgb * (0.85 + 0.55 * seed);
  vec3 color = mix(tan_hair, gray_brown, smoothstep(0.08, 0.55, v));
  return mix(color, black_hair, smoothstep(0.45, 0.92, v));
}

// Hair light: soft wrap, depth in the coat, two Kajiya-Kay lobes and a bright fringe against the light.
vec3 shade_coat(vec3 albedo, vec3 n, vec3 comb, vec3 view, float h, float ao, float lit, float jitter) {
  float depth = mix(1.0 - u[13].y, 1.16, pow(clamp(h, 0.0, 1.0), 0.75));
  float occlusion = mix(0.30, 1.0, ao);
  float wrap = clamp((dot(n, KEY) + 0.40) / 1.40, 0.0, 1.0);
  float shadow = mix(0.22, 1.0, lit);
  // A soft fill from the viewer keeps the face readable against the sun.
  vec3 fill = vec3(0.55, 0.55, 0.58) * max(dot(n, view), 0.0);
  vec3 color = albedo * depth * occlusion * (KEY_COLOR * wrap * shadow + ambient_light(n) * 0.85 + fill);

  vec3 tangent = normalize(comb + n * 0.45 + vec3(1e-4));
  vec3 halfway = normalize(KEY + view);
  float first = dot(normalize(tangent + n * (0.10 + jitter * 0.25)), halfway);
  float second = dot(normalize(tangent - n * (0.20 + jitter * 0.1)), halfway);
  float facing = clamp(dot(n, KEY) + 0.30, 0.0, 1.0) * shadow * occlusion * clamp(h, 0.0, 1.0);
  color += KEY_COLOR * pow(max(1.0 - first * first, 0.0), 45.0) * 0.018 * facing * u[11].w;
  color += (albedo + 0.012) * KEY_COLOR * pow(max(1.0 - second * second, 0.0), 12.0) * 0.30 * facing * u[11].w;

  float edge = 1.0 - clamp(dot(n, view), 0.0, 1.0);
  float behind = smoothstep(-0.2, 0.9, dot(n, normalize(vec3(-view.x, 0.9, -view.z))));
  color += RIM_COLOR * (albedo * 0.9 + 0.028) * pow(edge, 2.5) * behind * clamp(h, 0.0, 1.0) * mix(0.4, 1.0, ao);
  return color;
}
