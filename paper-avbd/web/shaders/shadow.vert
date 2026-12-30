uniform mat4 uLight;

void main() {
  vec3 p, n;
  shape(p, n);
  gl_Position = uLight * vec4(iPosition + turn(iTurn, p), 1.0);
}
