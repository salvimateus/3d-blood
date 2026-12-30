//#include common
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in vec3 a_surface;
layout(location = 5) in vec4 a_place; // position, yaw
layout(location = 6) in vec4 a_size; // scale, pitch
layout(location = 7) in vec4 a_paint; // color, material
layout(location = 8) in vec4 a_more; // roll

uniform bool u_depth;

out vec3 v_world;
out vec3 v_normal;
out vec3 v_color;
out vec2 v_uv;
out float v_ao;
flat out int v_material;

// Yaw after pitch after roll.
vec3 turn(vec3 v) {
  float c = cos(a_more.x), s = sin(a_more.x);
  v = vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
  c = cos(a_size.w); s = sin(a_size.w);
  v = vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
  c = cos(a_place.w); s = sin(a_place.w);
  return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}

void main() {
  v_world = a_place.xyz + turn(a_position * a_size.xyz);
  v_normal = turn(a_normal / a_size.xyz);
  v_color = a_color * a_paint.rgb;
  v_material = int(a_paint.w + 0.5) + 32;
  v_uv = a_surface.yz;
  v_ao = 1.0;
  gl_Position = (u_depth ? LIGHT_PROJECTION : VIEW_PROJECTION) * vec4(v_world, 1.0);
}
