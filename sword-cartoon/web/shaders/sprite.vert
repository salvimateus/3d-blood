//#include common

layout(location = 0) in vec4 place;
layout(location = 1) in vec4 look;

out vec2 v_uv;
out vec4 v_look;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 world = place.xyz + (u[16].xyz * corner.x + u[17].xyz * corner.y) * place.w;
  v_uv = corner;
  v_look = look;
  gl_Position = VIEW_PROJECTION * vec4(world, 1.0);
}
