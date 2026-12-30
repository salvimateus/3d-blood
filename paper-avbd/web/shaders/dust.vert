layout(location = 0) in vec4 iPlace;
layout(location = 1) in vec4 iTint;
uniform mat4 uView;
uniform vec3 uEye;
out vec2 vAt;
out vec4 vTint;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 look = normalize(uEye - iPlace.xyz);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), look));
  vec3 up = cross(look, side);
  vAt = corner;
  vTint = iTint;
  gl_Position = uView * vec4(iPlace.xyz + (side * corner.x + up * corner.y) * iPlace.w, 1.0);
}
