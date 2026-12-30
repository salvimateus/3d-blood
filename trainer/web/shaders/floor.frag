//#include common
//#include light

in vec3 v_position;
in vec4 v_light;
out vec4 color;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 p = v_position.xz;
  float far = smoothstep(1.2, 3.1, length(p));
  float grain = 1.0 - smoothstep(0.3, 0.9, length(fwidth(p)) * 130.0);
  // Rubber gym floor: dark tiles with coloured granules.
  vec3 base = vec3(0.050, 0.052, 0.057);
  float h = hash(floor(p * 130.0));
  vec2 cell = fract(p * 130.0) - 0.5;
  float dot_ = 1.0 - smoothstep(0.25, 0.45, length(cell));
  base += (step(0.90, h) * vec3(0.045, 0.045, 0.05) + step(0.975, h) * vec3(0.01, 0.05, 0.06)) * grain * dot_;
  base *= 0.92 + 0.16 * hash(floor(p * 45.0)) * grain;
  base *= 0.93 + 0.14 * hash(floor(p / 0.6 + 0.5));
  vec2 edge = abs(fract(p / 0.6) - 0.5) * 0.6;
  base *= mix(0.55, 1.0, smoothstep(0.001, 0.0045, min(edge.x, edge.y)));

  float shade = shadowed(v_light);
  // Contact shade under each sole.
  float contact = 1.0;
  for (float side = -1.0; side < 2.0; side += 2.0) {
    vec2 d = (p - vec2(side * 0.150, 0.035)) / vec2(0.085, 0.150);
    contact *= 1.0 - 0.62 * exp(-dot(d, d) * 1.2);
  }
  contact *= 1.0 - 0.28 * exp(-dot(p, p) * 7.0);

  vec3 view = normalize(EYE - v_position);
  vec3 light = vec3(1.0, 0.94, 0.86) * 2.6 * KEY.y * mix(0.30, 1.0, shade) + vec3(0.42, 0.47, 0.56);
  vec3 c = base * light * contact;
  c += vec3(0.05) * pow(1.0 - clamp(view.y, 0.0, 1.0), 4.0) * contact;
  c = mix(c, BACK_LOW * 0.98, far);
  color = vec4(tone(c), 1.0);
}
