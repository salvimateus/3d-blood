//#include common
in vec2 v_uv;

out vec4 color;

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  vec3 d = normalize(u[15].xyz + u[13].xyz * p.x + u[14].xyz * p.y);
  float time = u[9].y;
  // A warm fair evening: peach horizon, violet above, teal haze below.
  vec3 c = mix(vec3(1.0, 0.70, 0.55), vec3(0.45, 0.50, 0.92), smoothstep(0.0, 0.22, d.y));
  c = mix(c, vec3(0.16, 0.12, 0.45), smoothstep(0.18, 0.75, d.y));
  c = mix(c, vec3(0.34, 0.62, 0.68), smoothstep(0.0, -0.22, d.y));
  float sun = dot(d, normalize(vec3(-0.45, 0.20, 0.87)));
  c += vec3(1.0, 0.75, 0.35) * (smoothstep(0.9965, 0.998, sun) + 0.35 * pow(max(sun, 0.0), 24.0));
  float angle = atan(d.x, d.z);
  float cloud = sin(angle * 5.0 + time * 0.02) + sin(angle * 11.0 - time * 0.015 + d.y * 9.0) * 0.6 + sin(angle * 23.0 + d.y * 27.0) * 0.3;
  c = mix(c, vec3(1.0, 0.86, 0.86), smoothstep(0.7, 1.5, cloud) * smoothstep(0.02, 0.10, d.y) * smoothstep(0.32, 0.14, d.y) * 0.7);
  vec2 cell = floor(vec2(angle * 60.0, d.y * 90.0));
  float star = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  c += vec3(step(0.993, star)) * smoothstep(0.3, 0.6, d.y) * (0.5 + 0.5 * sin(time * 2.0 + star * 90.0)) * 0.6;
  color = vec4(c, 1.0);
}
