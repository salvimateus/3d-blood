//#include common
in vec3 v_position;
in vec3 v_normal;
in vec3 v_color;
in float v_shine;
in float v_inside;
out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  if (dot(n, view) < 0.0) n = -n;
  float rim = pow(1.0 - max(dot(n, view), 0.0), 2.5);
  vec3 light = v_color * (0.04 + rim * 0.5) + environment(reflect(-view, n)) * (0.08 + rim * 0.6);
  light += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, normalize(view + MOON)), 0.0), 120.0) * 2.0;
  color = vec4(light, 0.1 + rim * 0.45);
}
