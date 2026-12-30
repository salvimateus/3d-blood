precision highp float;
in float v_fade;
out vec4 color;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  color = vec4(vec3(1.0, 0.82, 0.6), smoothstep(1.0, 0.2, r) * min(v_fade, 1.0) * 0.5);
}
