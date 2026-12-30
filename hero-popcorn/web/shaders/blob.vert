//#include common
out vec2 v_uv;

void main() {
  v_uv = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : -1.0, gl_VertexID >= 2 ? 1.0 : -1.0);
  vec3 p = u[11].xyz + vec3(v_uv.x, 0.0, v_uv.y) * u[11].w;
  gl_Position = VIEW_PROJECTION * vec4(p, 1.0);
}
