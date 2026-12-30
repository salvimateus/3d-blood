//#include common
in vec3 v_world;
in vec3 v_normal;
in vec3 v_local;
in float v_seed;
out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u[8].xyz - v_world);
  if (dot(n, view) < 0.0) n = reflect(n, view);
  vec3 key = u[11].xyz;
  vec3 albedo = u[21].rgb * (0.7 + 0.6 * v_seed);
  float r = length(v_local.xz);
  albedo *= 0.75 + 0.35 * smoothstep(0.2, 0.75, r);

  float wrap = clamp((dot(n, key) + 0.5) / 1.5, 0.0, 1.0);
  vec3 c = albedo * (vec3(2.6, 2.3, 2.1) * wrap * wrap + 0.22);
  // Light crosses the thin middle of the disc.
  c += vec3(0.42, 0.018, 0.008) * pow(max(dot(view, -key) * 0.5 + 0.5, 0.0), 2.0) * (1.0 - 0.7 * smoothstep(0.0, 0.8, r));
  float edge = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  c += vec3(0.6, 0.04, 0.035) * edge * (0.8 + 0.5 * u[10].x);
  c += vec3(1.6, 1.1, 1.0) * ggx(n, view, key, 0.3, 0.035);

  float depth = dot(v_world - u[8].xyz, u[25].xyz);
  color = vec4(fogged(c, depth), depth);
}
