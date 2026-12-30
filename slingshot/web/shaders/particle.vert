//#include common
layout(location = 0) in vec4 iPosition;  // w size
layout(location = 1) in vec4 iColor;     // w alpha
layout(location = 2) in vec4 iKind;      // x kind, y seed
out vec2 vAt;
out vec4 vColor;
out float vSeed;
flat out int vKind;

void main() {
  const vec2 corners[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
  vAt = corners[gl_VertexID];
  vColor = iColor;
  vKind = int(iKind.x + 0.5);
  vSeed = iKind.y;
  vec3 p = iPosition.xyz + (uRight.xyz * vAt.x + uUp * vAt.y) * iPosition.w;
  gl_Position = uView * vec4(p, 1.0);
}
