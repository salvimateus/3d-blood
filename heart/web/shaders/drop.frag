//#include common
in vec2 v_corner;
in vec3 v_world;
out vec4 color;

void main() {
  float r2 = dot(v_corner, v_corner);
  if (r2 > 1.0) discard;
  vec3 n = u[23].xyz * v_corner.x + u[24].xyz * v_corner.y - u[25].xyz * sqrt(1.0 - r2);
  vec3 view = normalize(u[8].xyz - v_world);
  vec3 key = u[11].xyz;
  vec3 c = u[21].rgb * (0.25 + 1.8 * max(dot(n, key), 0.0));
  c += vec3(0.55, 0.03, 0.02) * r2 * r2;
  c += vec3(2.0, 1.4, 1.3) * ggx(n, view, key, 0.22, 0.05);
  float depth = dot(v_world - u[8].xyz, u[25].xyz);
  color = vec4(fogged(c, depth), depth);
}
