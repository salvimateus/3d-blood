out vec2 vScreen;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vScreen = p * 2.0 - 1.0;
  gl_Position = vec4(vScreen, 0.0, 1.0);
}
