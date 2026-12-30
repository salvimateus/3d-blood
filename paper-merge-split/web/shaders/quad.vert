uniform vec3 corner;
uniform vec2 extent;
out vec3 world;

void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  world = corner + vec3(c.x * extent.x, 0.0, c.y * extent.y);
  gl_Position = VIEW_PROJ * vec4(world, 1.0);
}
