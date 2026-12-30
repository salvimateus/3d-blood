#version 300 es
// A dim studio wall with a soft light behind the head.
precision highp float;
in vec2 v_uv;
uniform float u_aspect;
uniform float u_turn;
out vec4 color;

void main() {
  vec2 p = v_uv - vec2(0.5 - u_turn * 0.04, 0.60);
  p.x *= u_aspect;
  float glow = exp(-dot(p, p) * 3.2);
  vec3 wall = mix(vec3(0.012, 0.010, 0.011), vec3(0.040, 0.030, 0.028), v_uv.y);
  wall += vec3(0.150, 0.095, 0.068) * glow;
  wall += vec3(0.010, 0.016, 0.026) * exp(-dot(v_uv - vec2(0.05, 0.4), v_uv - vec2(0.05, 0.4)) * 5.0);
  // The edge of a table.
  float table = smoothstep(0.185, 0.180, v_uv.y);
  wall = mix(wall, vec3(0.016, 0.011, 0.009) + vec3(0.03, 0.018, 0.010) * glow, table * 0.0);
  color = vec4(wall, 1.0);
}
