layout(location = 0) in vec3 core;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 iPosition;
layout(location = 3) in vec4 iTurn;
layout(location = 4) in vec3 iHalf;
layout(location = 5) in vec3 iColor;
layout(location = 6) in float iMaterial;
uniform int uMesh;

vec3 turn(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

// Sizes the unit mesh: rounded box, ellipsoid, cylinder or chain link.
void shape(out vec3 p, out vec3 n) {
  if (uMesh == 0) {
    float r = min(0.085, min(iHalf.x, min(iHalf.y, iHalf.z)) * 0.55);
    p = core * (iHalf - r) + normal * r;
    n = normal;
  } else if (uMesh == 3) {
    float ring = 0.11;
    p = vec3(core.x * ring, 0.0, core.z * (iHalf.z + 0.05 - ring) + core.y * ring) + normal * 0.036;
    n = normal;
  } else {
    p = core * iHalf;
    n = normalize(normal / iHalf);
  }
}
