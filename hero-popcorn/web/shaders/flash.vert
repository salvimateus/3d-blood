//#include common
out vec2 v_uv;

void main() {
  v_uv = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : -1.0, gl_VertexID >= 2 ? 1.0 : -1.0);
  gl_Position = VIEW_PROJECTION * vec4(u[10].xyz, 1.0);
  float size = 0.2 + 0.32 * u[9].z;
  gl_Position.xy += v_uv * size * vec2(length(vec3(u[0].x, u[1].x, u[2].x)), length(vec3(u[0].y, u[1].y, u[2].y)));
  // A little toward the eye, so the mouth does not cut the star.
  gl_Position.z -= 0.004 * gl_Position.w;
}
