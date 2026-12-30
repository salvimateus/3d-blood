//#include common
out vec3 v_ray;

void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  vec4 far = inverse(VIEW_PROJECTION) * vec4(p, 1.0, 1.0);
  v_ray = far.xyz / far.w - EYE;
  gl_Position = vec4(p, 0.0, 1.0);
}
