//#include common
in vec2 v_uv;
out vec4 color;

void main() {
  float aspect = u[20].y;
  vec2 p = (v_uv - 0.5) * vec2(aspect, 1.0) / min(aspect * 1.25, 1.0);
  float kick = u[10].x;
  float t = u[8].w;
  float d = length(p * vec2(1.1, 0.85));
  // Slow clouds that turn with the camera.
  vec3 ray = normalize(u[25].xyz + u[23].xyz * p.x * u[18].w * 2.0 + u[24].xyz * p.y * u[18].w * 2.0);
  float mist = noise(ray * 4.0 + vec3(0.0, t * 0.05, 0.0)) * 0.6 + noise(ray * 9.0 - vec3(t * 0.04)) * 0.4;
  float glow = exp(-d * d * 4.2) * (0.75 + u[27].w * kick) + exp(-d * d * 1.3) * 0.22;
  vec3 c = u[17].rgb * 0.45 + u[22].rgb * glow * (0.45 + 1.1 * mist * mist);
  color = vec4(c, u[20].z + 6.0);
}
