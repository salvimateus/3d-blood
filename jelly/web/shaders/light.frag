//#include common
uniform vec3 u_tint;
uniform int u_focus;
in vec3 v_normal;
in float v_height;
out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  float facing = abs(dot(n, LIGHT));
  float fade = 1.0 / (1.0 + v_height * 0.45);
  if (u_focus == 1) {
    // A convex jelly gathers light: brightest where the surface faces the lamp.
    color = vec4(u_tint * (pow(facing, 12.0) * 0.55 + pow(facing, 3.0) * 0.05) * fade, 1.0);
  } else {
    vec3 through = mix(u_tint, vec3(1.0), 0.12) * mix(0.45, 0.9, facing * facing);
    color = vec4(mix(vec3(1.0), through, fade), 1.0);
  }
}
