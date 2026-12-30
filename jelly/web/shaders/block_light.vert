//#include common
uniform mat4 u_model;
out vec3 v_normal;
out float v_height;

void main() {
  int face = gl_VertexID / 6;
  int k = gl_VertexID % 6;
  vec2 c = vec2(k == 1 || k == 2 || k == 4 ? 1.0 : -1.0, k == 2 || k == 4 || k == 5 ? 1.0 : -1.0);
  int axis = face / 2;
  vec3 p;
  p[axis] = face % 2 == 0 ? 1.0 : -1.0;
  p[(axis + 1) % 3] = c.x;
  p[(axis + 2) % 3] = c.y;
  vec3 world = (u_model * vec4(p, 1.0)).xyz;
  v_normal = vec3(0.0, 1.0, 0.0);
  v_height = world.y;
  gl_Position = vec4(groundPoint(world) / LIGHT_EXTENT, 0.0, 1.0);
}
