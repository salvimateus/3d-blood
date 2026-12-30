//#include common
in vec3 vWorld;
out vec4 color;
void main() {
  float t = uEye.w;
  vec2 p = vWorld.xz;
  // The stream runs towards the camera.
  float a = noise(vec3(p * vec2(3.0, 2.0) - vec2(0.0, t * 1.3), t * 0.3));
  float b = noise(vec3(p * vec2(7.0, 5.0) - vec2(0.3, t * 2.6), t * 0.5));
  float c = noise(vec3(p * vec2(3.0, 2.0) - vec2(0.0, t * 1.3) + 0.2, t * 0.3));
  vec3 n = normalize(vec3((a - c) * 0.9 + (b - 0.5) * 0.25, 1.0, (b - a) * 0.35));
  vec3 view = normalize(uEye.xyz - vWorld);
  float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(n, view), 0.0), 4.0);
  float shade = shadowAt(vWorld, vec3(0.0, 1.0, 0.0));
  vec3 deep = vec3(0.03, 0.14, 0.14) * (0.5 + shade);
  vec3 lit = mix(deep, environment(reflect(-view, n)), fresnel);
  lit += pow(max(dot(n, normalize(view + LIGHT)), 0.0), 220.0) * SUN * shade;
  float foam = step(0.78, b * a * 1.9);
  lit += foam * 0.25 * shade;
  float alpha = clamp(0.55 + fresnel + foam * 0.3, 0.0, 0.92);
  color = vec4(lit * alpha, alpha);
}
