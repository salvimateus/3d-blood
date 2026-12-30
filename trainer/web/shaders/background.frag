//#include common

in vec2 v_screen;
out vec4 color;

void main() {
  float y = v_screen.y * 0.5 + 0.5;
  vec3 c = mix(BACK_LOW, BACK_TOP, smoothstep(0.12, 1.0, y));
  // A soft pool of light behind the person.
  vec2 d = vec2(v_screen.x * u[9].z, v_screen.y - 0.25);
  c += vec3(0.07, 0.065, 0.055) * exp(-dot(d, d) * 1.6);
  c *= 1.0 - 0.14 * dot(v_screen * 0.6, v_screen * 0.6);
  color = vec4(tone(c), 1.0);
}
