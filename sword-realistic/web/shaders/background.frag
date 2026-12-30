//#include common
//#include display
in vec2 v_ndc;
out vec4 color;

void main() {
  vec3 dir = normalize(u[13].xyz + u[11].xyz * v_ndc.x + u[12].xyz * v_ndc.y);
  float edge = 1.0 - 0.3 * dot(v_ndc * 0.7, v_ndc * 0.7);
  color = vec4(display(backdrop(dir) * edge), 1.0);
}
