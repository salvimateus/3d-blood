in vec2 ndc;
out vec4 color;

void main() {
  vec3 ray = normalize(u[19].xyz + u[17].xyz * ndc.x / u[18].w + u[18].xyz * ndc.y / u[17].w);
  if (STAGE == 4) {
    color = vec4(tone(mix(vec3(0.02, 0.028, 0.045), vec3(0.07, 0.11, 0.2), max(0.0, ray.y + 0.15))), 1.0);
    return;
  }
  vec3 c = mix(vec3(0.95, 0.86, 0.72), vec3(0.22, 0.47, 0.85), smoothstep(-0.05, 0.5, ray.y));
  c += SUN_COLOR * pow(max(0.0, dot(ray, SUN)), 40.0) * 0.4;
  color = vec4(tone(c), 1.0);
}
