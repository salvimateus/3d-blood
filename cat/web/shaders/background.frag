//#include common
in vec2 v_uv;
out vec4 color;

void main() {
  float aspect = u[24].w;
  vec2 p = (v_uv - 0.5) * vec2(aspect, 1.0);
  vec3 wall = mix(u[22].rgb, u[21].rgb, smoothstep(0.15, 0.95, v_uv.y));
  // A warm pool of light behind the cat.
  wall += vec3(0.20, 0.13, 0.07) * smoothstep(0.75, 0.0, length((p - vec2(-0.12, 0.08)) * vec2(0.85, 1.0)));
  // Soft lamps far behind.
  vec2 lamps[5] = vec2[](vec2(-0.66, 0.24), vec2(-0.46, 0.38), vec2(0.58, 0.30), vec2(0.72, 0.10), vec2(0.40, 0.42));
  float sizes[5] = float[](0.085, 0.050, 0.070, 0.045, 0.035);
  for (int i = 0; i < 5; i++) {
    float d = length(p - lamps[i] * vec2(max(aspect * 0.62, 0.55), 1.0));
    wall += vec3(0.16, 0.11, 0.07) * smoothstep(sizes[i], sizes[i] * 0.55, d) * (0.85 + 0.15 * sin(TIME * 0.6 + float(i) * 2.0));
  }
  wall *= 1.0 - 0.34 * smoothstep(0.35, 1.05, length(p * vec2(0.8, 1.0)));
  vec3 srgb = pow(wall, vec3(1.0 / 2.2));
  color = vec4(srgb + (hash13(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0, 1.0);
}
