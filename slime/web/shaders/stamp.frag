precision highp float;
in vec4 v_color;
out vec4 color;
// A round brush. The union of many gives the trail its smooth edge.
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float soft = smoothstep(1.0, 0.45, r);
  if (soft <= 0.0) discard;
  color = vec4(v_color.rgb, soft * v_color.a);
}
