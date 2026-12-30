in vec2 v_look;
out vec4 color;

void main() {
  color = vec4(1.0, 0.975, 0.945, v_look.x * (1.0 - v_look.y * v_look.y * 0.55));
}
