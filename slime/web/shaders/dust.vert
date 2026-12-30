//#include common
out float v_fade;

// Motes that drift near the lamps.
void main() {
  float i = float(gl_VertexID);
  vec3 seed = fract(vec3(i * 0.1031, i * 0.11369, i * 0.13787) + vec3(0.13, 0.71, 0.29) * floor(i * 0.37));
  seed = fract(seed * 43.7585 + seed.yzx);
  vec3 p = vec3(seed.x * 27.0 - 13.5, fract(seed.y + u_time * 0.006 * (0.5 + seed.z)) * 4.5, seed.z * 13.0 - 6.5);
  p.x += sin(u_time * 0.21 + i) * 0.25;
  p.z += cos(u_time * 0.17 + i * 1.7) * 0.25;
  float near = 0.0;
  for (int k = 0; k < 3; k++) near += 1.0 / (1.0 + dot(lampPosition(k) - p, lampPosition(k) - p) * 0.35);
  v_fade = near;
  gl_Position = u_viewProj * vec4(p, 1.0);
  gl_PointSize = clamp(14.0 / max(gl_Position.w, 1.0), 1.0, 3.0);
}
