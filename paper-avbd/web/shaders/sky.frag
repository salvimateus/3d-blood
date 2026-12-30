in vec2 vAt;
out vec4 color;

void main() {
  vec3 base = mix(vec3(0.93, 0.76, 0.62), vec3(0.45, 0.62, 0.76), smoothstep(-0.7, 1.0, vAt.y));
  float halo = max(1.0 - length(vAt - vec2(-0.55, 0.75)) * 0.75, 0.0);
  base += vec3(0.22, 0.14, 0.06) * halo * halo;
  base *= 1.0 - 0.16 * dot(vAt * 0.6, vAt * 0.6);
  color = vec4(base, 1.0);
}
