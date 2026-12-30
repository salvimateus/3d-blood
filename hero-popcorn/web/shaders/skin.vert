//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in vec3 a_surface; // material, u, v
layout(location = 4) in vec4 a_skin; // bone a, bone b, weight of b, occlusion

uniform bool u_depth;

out vec3 v_world;
out vec3 v_normal;
out vec3 v_color;
out vec2 v_uv;
out float v_ao;
flat out int v_material;

// Position in xyz, or a normal through the cofactor matrix so that squash keeps it right.
void bone(int index, out vec3 position, out vec3 normal) {
  vec4 x = u[19 + index * 3];
  vec4 y = u[20 + index * 3];
  vec4 z = u[21 + index * 3];
  vec4 p = vec4(a_position, 1.0);
  position = vec3(dot(x, p), dot(y, p), dot(z, p));
  normal = vec3(dot(cross(y.xyz, z.xyz), a_normal), dot(cross(z.xyz, x.xyz), a_normal), dot(cross(x.xyz, y.xyz), a_normal));
}

void main() {
  vec3 pa, na, pb, nb;
  bone(int(a_skin.x + 0.5), pa, na);
  bone(int(a_skin.y + 0.5), pb, nb);
  v_world = mix(pa, pb, a_skin.z);
  v_normal = mix(na, nb, a_skin.z);
  v_color = a_color;
  v_material = int(a_surface.x + 0.5);
  v_uv = a_surface.yz;
  v_ao = a_skin.w;
  gl_Position = (u_depth ? LIGHT_PROJECTION : VIEW_PROJECTION) * vec4(v_world, 1.0);
}
