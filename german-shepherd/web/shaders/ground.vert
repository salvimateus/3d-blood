//#include common
out vec3 v_world;

// The meadow far below the platforms.
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  v_world = vec3(corner.x * 320.0, -4.5, corner.y * 320.0 + 40.0);
  gl_Position = VIEW_PROJECTION * vec4(v_world, 1.0);
}
