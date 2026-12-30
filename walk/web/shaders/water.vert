//#include common
out vec3 vWorld;
void main() {
  const vec2 corners[6] = vec2[6](vec2(0, 0), vec2(0, 1), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(1, 0));
  vec2 c = corners[gl_VertexID];
  vWorld = vec3(mix(3.0, 13.6, c.x), -0.3, mix(-7.4, 7.6, c.y));
  gl_Position = uView * vec4(vWorld, 1.0);
}
