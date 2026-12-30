//#include common
in vec2 v_uv;

out vec4 color;

void main() {
  float r = length(v_uv);
  float spike = abs(fract(atan(v_uv.y, v_uv.x) * 1.5915494) * 2.0 - 1.0);
  float star = 0.42 + 0.56 * spike * spike;
  float shape = 1.0 - smoothstep(star - 0.04, star + 0.02, r);
  float core = 1.0 - smoothstep(0.1, 0.42, r);
  vec3 c = mix(vec3(1.0, 0.55, 0.10), vec3(1.0, 0.96, 0.70), core);
  float alpha = max(shape, core) * u[9].z;
  color = vec4(c * alpha, alpha * 0.9);
}
