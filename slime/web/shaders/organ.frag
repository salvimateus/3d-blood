//#include common
in vec3 v_position;
in vec3 v_normal;
in vec3 v_color;
in float v_shine;
in float v_inside;
out vec4 color;

// An organ deep in the mass (dark and matte), or an eye at the tip of a stalk (black and wet).
void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  float facing = max(dot(n, view), 0.0);
  float eye = v_inside;
  vec3 base = mix(vec3(0.045, 0.012, 0.01), vec3(0.008, 0.006, 0.004), eye);
  vec3 lit = base * (0.5 + lighting(v_position, n, 1.0));
  lit += vec3(0.5, 0.4, 0.1) * eye * pow(1.0 - facing, 3.0) * 0.5;
  lit += vec3(0.85, 0.92, 1.0) * pow(max(dot(n, normalize(view + MOON)), 0.0), 300.0) * eye * 1.2;
  color = vec4(lit, length(v_position - u_eye));
}
