//#include deform
void main() {
  vec3 p, n;
  deform(p, n);
  gl_Position = mat4(u[4], u[5], u[6], u[7]) * vec4(p, 1.0);
}
