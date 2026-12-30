//#include deform
out vec3 v_world;
out vec3 v_rest;
out vec3 v_normal;
out vec4 v_look;
out vec4 v_vessel;
out float v_thickness;

void main() {
  vec3 p, n;
  deform(p, n);
  v_world = p;
  v_rest = a_pos;
  v_normal = n;
  v_look = a_look;
  v_vessel = a_vessel;
  v_thickness = a_extra.x;
  gl_Position = mat4(u[0], u[1], u[2], u[3]) * vec4(p, 1.0);
}
