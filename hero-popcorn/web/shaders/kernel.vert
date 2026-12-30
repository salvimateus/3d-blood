//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in vec3 a_surface;
layout(location = 5) in vec4 a_place; // position, scale
layout(location = 6) in vec4 a_spin; // axis, angle

uniform bool u_depth;

out vec3 v_world;
out vec3 v_normal;
out vec3 v_color;
out vec2 v_uv;
out float v_ao;
flat out int v_material;

vec3 turn(vec3 v) {
  float c = cos(a_spin.w);
  float s = sin(a_spin.w);
  return v * c + cross(a_spin.xyz, v) * s + a_spin.xyz * dot(a_spin.xyz, v) * (1.0 - c);
}

void main() {
  v_world = a_place.xyz + turn(a_position) * a_place.w;
  v_normal = turn(a_normal);
  v_color = a_color;
  v_material = int(a_surface.x + 0.5);
  v_uv = a_surface.yz;
  // The folds between the puffs stay a little darker.
  v_ao = clamp(length(a_position) * 0.9, 0.55, 1.0);
  gl_Position = (u_depth ? LIGHT_PROJECTION : VIEW_PROJECTION) * vec4(v_world, 1.0);
}
