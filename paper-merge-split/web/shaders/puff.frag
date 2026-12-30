in vec2 at;
in float fade;
out vec4 color;

void main() {
  float a = smoothstep(1.0, 0.1, length(at)) * fade * 0.4;
  color = vec4(0.97, 0.88, 0.72, a);
}
