//#include common
//#include fur
uniform float u_shells;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_comb;
out vec4 v_look;
out vec4 v_rest;
out float v_h;
out float v_ao;
out float v_len;
out float v_pressed;

void main() {
  Vertex v = fetch(gl_VertexID);
  float h = float(gl_InstanceID) / max(u_shells - 1.0, 1.0);
  vec3 p = fur_point(v, h);
  v_world = p;
  v_normal = v.n;
  v_comb = v.comb;
  v_look = v.look;
  v_rest = v.rest;
  v_h = h;
  v_ao = v.ao;
  v_len = v.len;
  v_pressed = pressed(v.p);
  gl_Position = VIEW_PROJECTION * vec4(p, 1.0);
}
