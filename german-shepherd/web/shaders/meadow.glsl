// What the park shares: the colors of the lawn, the shade below the dog and the far haze.

// A soft blob on the surface right under the dog, at any height, to judge a landing.
float contact(vec3 p) {
  float level = step(abs(p.y - u[14].y), 0.09);
  float d = length(p.xz - u[14].xz);
  return 1.0 - u[15].w * level * smoothstep(u[14].w, 0.05, d);
}

vec3 meadow(vec2 at) {
  float patch_noise = noise(vec3(at * 2.2, 0.0)) * 0.6 + noise(vec3(at * 7.0, 3.0)) * 0.4;
  return mix(vec3(0.085, 0.130, 0.024), vec3(0.200, 0.190, 0.050), smoothstep(0.35, 0.75, patch_noise));
}

vec3 into_distance(vec3 c, vec3 p) {
  return mix(c, HORIZON * 0.80, smoothstep(26.0, 120.0, length(p - EYE)) * 0.85);
}
