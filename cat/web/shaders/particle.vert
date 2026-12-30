//#include common
layout(location = 0) in vec4 a_place;
layout(location = 1) in vec4 a_look;
out vec2 v_corner;
out vec2 v_look;

void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  v_corner = corner;
  v_look = a_look.xy;
  float c = cos(a_look.z), s = sin(a_look.z);
  vec2 turned = mat2(c, s, -s, c) * corner * a_place.w;
  vec3 p = a_place.xyz + u[24].xyz * turned.x + u[25].xyz * turned.y;
  gl_Position = a_look.x > 0.001 ? VIEW_PROJECTION * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
