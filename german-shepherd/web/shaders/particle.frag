//#include common
in vec2 v_at;
flat in vec4 v_state;
out vec4 color;

void main() {
  int kind = int(v_state.x + 0.5);
  float age = v_state.y;
  float r = length(v_at);
  float fade = 1.0 - age;
  vec3 c;
  float a;
  if (kind == 0) {
    c = vec3(0.62, 0.52, 0.36);
    a = smoothstep(1.0, 0.2, r) * fade * 0.55;
  } else if (kind == 1) {
    c = vec3(0.98, 0.97, 0.90);
    a = smoothstep(0.16, 0.03, abs(r - 0.82)) * fade;
  } else if (kind == 2) {
    c = vec3(1.0, 0.86, 0.35);
    a = smoothstep(1.0, 0.0, r + 2.5 * abs(v_at.x * v_at.y)) * fade;
  } else if (kind == 3) {
    c = mix(vec3(0.22, 0.38, 0.07), vec3(0.62, 0.48, 0.09), fract(v_state.z * 3.7));
    a = step(r, 1.0) * min(fade * 3.0, 1.0);
  } else if (kind == 4) {
    c = 0.55 + 0.45 * cos(6.28 * (fract(v_state.z * 5.3) + vec3(0.0, 0.33, 0.66)));
    a = min(fade * 4.0, 1.0);
  } else {
    c = vec3(1.0);
    a = fade * 0.35 * (1.0 - abs(v_at.x));
  }
  if (a < 0.01) discard;
  color = vec4(c, a);
}
