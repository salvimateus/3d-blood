//#include common
layout(location = 0) in vec3 core;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 iPosition;  // w material
layout(location = 3) in vec4 iTurn;
layout(location = 4) in vec4 iHalf;      // w glow
layout(location = 5) in vec4 iColor;
uniform int uMesh;
uniform int uPass;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vLocalNormal;
out vec3 vColor;
out vec3 vHalf;
out float vGlow;
flat out int vMaterial;

vec3 turn(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
  int material = int(iPosition.w + 0.5);
  vec3 half_ = iHalf.xyz;
  vec3 p;
  vec3 n = normal;
  if (uMesh == 0) {
    float r = min(0.075, min(half_.x, min(half_.y, half_.z)) * 0.55);
    p = core * (half_ - r) + normal * r;
  } else if (uMesh == 2) {
    p = core * half_;
    n = normalize(normal / half_);
  } else if (uMesh == 3) {
    p = core * (half_.x - half_.y) + normal * half_.y;
  } else {
    p = core * half_;
    n = normalize(normal / max(half_, vec3(0.001)));
  }
  // Foliage and hills get a ragged outline.
  if (material == 23 || material == 24) {
    vec3 s = core * (material == 23 ? 4.0 : 5.0) + iPosition.xyz * 0.7;
    float bump = sin(s.x * 1.3 + s.y) * sin(s.y * 1.7 + s.z * 0.6) + 0.6 * sin(s.z * 2.6 - s.x) * sin(s.x * 2.2 + s.y * 1.9);
    p *= 1.0 + bump * (material == 23 ? 0.16 : 0.11);
  }
  vWorld = iPosition.xyz + turn(iTurn, p);
#ifdef SHADOW
  // Glass lets the sun pass.
  gl_Position = material == 3 || material == 12 || material == 13 || material == 21 || material == 24 ? vec4(2.0, 2.0, 2.0, 1.0) : uLight * vec4(vWorld, 1.0);
#else
  vNormal = turn(iTurn, n);
  vLocal = p;
  vLocalNormal = n;
  vColor = iColor.rgb;
  vHalf = half_;
  vGlow = iHalf.w;
  vMaterial = material;
  bool glass = material == 3;
  gl_Position = glass == (uPass == 1) ? uView * vec4(vWorld, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
#endif
}
