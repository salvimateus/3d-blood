in vec4 v_color;
in float v_side;
out vec4 color;

void main() {
  color = vec4(v_color.rgb, v_color.a * (1.0 - v_side * v_side * 0.45));
}
