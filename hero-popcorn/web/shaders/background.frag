//#include common
in vec2 v_uv;

out vec4 color;

void main() {
  float aspect = u[9].x;
  float time = u[9].y;
  vec2 p = (v_uv - vec2(0.5, 0.53)) * vec2(aspect, 1.0);
  float r = length(p);
  vec3 c = mix(vec3(0.20, 0.80, 0.86), vec3(0.20, 0.36, 0.84), smoothstep(0.02, 0.45, r));
  c = mix(c, vec3(0.19, 0.08, 0.40), smoothstep(0.38, 1.05, r));
  // Slow sun rays behind the hero.
  float angle = atan(p.y, p.x);
  float rays = smoothstep(-0.12, 0.12, sin(angle * 14.0 + time * 0.16));
  c += vec3(0.10, 0.13, 0.12) * rays * smoothstep(0.08, 0.35, r) * (1.0 - smoothstep(0.45, 1.0, r));
  c += vec3(0.30, 0.28, 0.14) * exp(-r * r * 11.0);
  // Drifting rounded squares, like confetti far away.
  for (int i = 0; i < 9; i++) {
    float k = float(i);
    vec2 at = vec2(fract(k * 0.618034 + 0.11) - 0.5, fract(k * 0.3819 + time * 0.012 * (1.0 + mod(k, 3.0))) * 1.3 - 0.65);
    vec2 d = (v_uv - 0.5 - at) * vec2(aspect, 1.0);
    float turn = k + time * 0.1 * (mod(k, 2.0) * 2.0 - 1.0);
    d = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d;
    float size = 0.012 + 0.014 * fract(k * 0.77);
    float shape = length(max(abs(d) - size, 0.0)) - size * 0.45;
    vec3 tint = mod(k, 3.0) < 1.0 ? vec3(1.0, 0.80, 0.25) : mod(k, 3.0) < 2.0 ? vec3(1.0, 0.35, 0.60) : vec3(0.45, 1.0, 0.95);
    c = mix(c, tint, (1.0 - smoothstep(0.0, 0.004, shape)) * 0.30 * smoothstep(0.22, 0.45, r));
  }
  // A floor glow that seats the podium.
  c *= 1.0 - 0.35 * smoothstep(0.2, 0.0, v_uv.y);
  color = vec4(c, 1.0);
}
