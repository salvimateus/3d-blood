//#include common

out vec3 v_position;
out vec4 v_light;

void main() {
  vec2 corner = vec2((gl_VertexID & 1) == 0 ? -1.0 : 1.0, (gl_VertexID & 2) == 0 ? -1.0 : 1.0);
  v_position = vec3(corner.x * 3.2, 0.0, corner.y * 3.2);
  v_light = LIGHT * vec4(v_position, 1.0);
  gl_Position = VIEW * vec4(v_position, 1.0);
}
