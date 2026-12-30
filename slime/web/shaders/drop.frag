//#include common
in vec3 v_position;
in vec3 v_normal;
in vec3 v_color;
in float v_shine;
in float v_inside;
out vec4 color;

// A small bead of goo.
void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  float facing = max(dot(n, view), 0.0);
  vec3 lit = u_tint * u_tint * (0.25 + 0.7 * max(dot(n, MOON), 0.0) + 0.6 * (1.0 - facing) + u_glow);
  lit += environment(reflect(-view, n)) * (0.06 + 0.5 * pow(1.0 - facing, 4.0));
  lit += vec3(1.0) * pow(max(dot(n, normalize(view + MOON)), 0.0), 80.0) * 2.0;
  color = vec4(lit, length(v_position - u_eye));
}
