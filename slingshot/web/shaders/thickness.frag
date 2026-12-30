//#include common
in vec3 vWorld;
out vec4 color;
void main() {
  float d = length(vWorld - uEye.xyz);
  color = vec4(gl_FrontFacing ? -d : d, 0.0, 0.0, 0.0);
}
