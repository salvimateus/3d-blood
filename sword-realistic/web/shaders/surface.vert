//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_tangent;
layout(location = 3) in vec4 a_coords;
layout(location = 4) in float a_material;
out vec3 v_world;
out vec3 v_local;
out vec3 v_normal;
out vec3 v_tangent;
out vec4 v_coords;
flat out int v_material;

void main() {
  v_material = int(a_material + 0.5);
  bool stone = v_material == 3;
  v_local = a_position;
  v_world = stone ? a_position : lean(a_position);
  v_normal = stone ? a_normal : lean(a_normal);
  v_tangent = stone ? a_tangent : lean(a_tangent);
  v_coords = a_coords;
  gl_Position = view_projection() * vec4(v_world, 1.0);
}
