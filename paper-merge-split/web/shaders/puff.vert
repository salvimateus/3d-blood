layout(location = 0) in vec4 puff;
layout(location = 1) in float life;
out vec2 at;
out float fade;

void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 toward = normalize(EYE - puff.xyz);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.001), toward));
  vec3 world = puff.xyz + (side * c.x + cross(toward, side) * c.y) * puff.w;
  at = c;
  fade = life;
  gl_Position = VIEW_PROJ * vec4(world, 1.0);
}
