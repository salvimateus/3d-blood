//#include common
in vec3 v_world;
in vec3 v_normal;
out vec4 color;

float blob(vec2 p, vec2 c, vec2 r, float strength) {
  return 1.0 - strength * smoothstep(1.55, 0.35, length((p - c) / r));
}

void main() {
  vec3 p = v_world;
  vec3 n = normalize(v_normal);
  vec3 view = normalize(EYE - p);
  float knit = noise(vec3(p.x * 95.0, p.y * 95.0, p.z * 95.0)) * 0.6 + noise(p * 31.0) * 0.4;
  vec3 albedo = u[23].rgb * (0.82 + 0.36 * knit);
  // A piping seam round the rim.
  float radius = length(vec2(p.x / 1.02, (p.z - 0.05) / 0.86));
  albedo = mix(albedo, u[14].rgb * 0.9, smoothstep(0.020, 0.008, abs(p.y + 0.135)) * smoothstep(0.9, 1.0, radius));

  // Contact shadow under the body, paws, feet and tail; it fades when the cat hops.
  float air = 1.0 - clamp(u[25].w * 3.0, 0.0, 0.6);
  vec2 g = p.xz;
  float shadow = blob(g, vec2(0.0, -0.08), vec2(0.66, 0.52), 0.74 * air);
  shadow *= blob(g, vec2(0.15, 0.43), vec2(0.17, 0.17), 0.45 * air) * blob(g, vec2(-0.15, 0.43), vec2(0.17, 0.17), 0.45 * air);
  shadow *= blob(g, vec2(0.39, 0.23), vec2(0.17, 0.22), 0.35 * air) * blob(g, vec2(-0.39, 0.23), vec2(0.17, 0.22), 0.35 * air);
  shadow *= blob(g, vec2(0.74, -0.08), vec2(0.19, 0.30), 0.35 * air) * blob(g, vec2(0.69, 0.36), vec2(0.22, 0.20), 0.35 * air) * blob(g, vec2(0.46, 0.64), vec2(0.17, 0.14), 0.38 * air);
  shadow = mix(1.0, shadow, step(-0.05, p.y));

  vec3 lit = albedo * diffuse_light(n) * shadow * mix(0.62, 1.0, smoothstep(-0.27, -0.02, p.y));
  lit += RIM_COLOR * pow(1.0 - max(dot(n, view), 0.0), 3.0) * 0.16 * albedo;
  color = vec4(to_screen(lit), 1.0);
}
