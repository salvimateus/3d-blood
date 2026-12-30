in vec2 v_uv;

out vec4 color;

void main() {
  float r = length(v_uv);
  float alpha = (1.0 - smoothstep(0.55, 1.0, r)) * 0.55;
  color = vec4(vec3(0.08, 0.02, 0.16) * alpha, alpha);
}
