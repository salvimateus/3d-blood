//#include common
in vec3 v_ray;
uniform vec2 u_size;
out vec4 color;

// Speed lines at the edges of a sprint, and the dark of a return to the checkpoint.
void main() {
  vec2 p = (gl_FragCoord.xy / u_size - 0.5) * vec2(u_size.x / u_size.y, 1.0);
  float r = length(p);
  float around = atan(p.y, p.x) * 46.0;
  float line = step(0.83, hash13(vec3(floor(around), floor(TIME * 18.0), 1.0))) * smoothstep(0.5, 0.0, abs(fract(around) - 0.5));
  float lines = line * smoothstep(0.42, 0.95, r) * u[17].x * 0.38;
  float fade = u[17].y;
  color = vec4(mix(vec3(1.0), vec3(0.03, 0.04, 0.03), step(0.001, fade)), max(lines * (1.0 - step(0.001, fade)), smoothstep(0.0, 0.85, fade)));
}
