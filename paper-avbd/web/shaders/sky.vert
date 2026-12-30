out vec2 vAt;

void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  vAt = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}
