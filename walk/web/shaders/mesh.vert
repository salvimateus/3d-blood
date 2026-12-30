//#include common
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 tint;
layout(location = 3) in float extra;
#ifdef TRUNK
uniform vec3 uBones[20];  // five frames: three columns and an offset
uniform float uLook;
#else
layout(location = 4) in vec3 iX;
layout(location = 5) in vec3 iY;
layout(location = 6) in vec3 iZ;
layout(location = 7) in vec3 iAt;
layout(location = 8) in vec4 iColor;  // w material, with the taper of a tube in its fraction
#endif
uniform int uKind;       // 0 instance, 1 ground, 2 trunk
uniform float uShell;
uniform float uFur;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec3 vRest;
flat out int vMaterial;
out float vShell;

void main() {
  vec3 world;
  vec3 n;
  vec3 color;
  vec3 rest;
  int material;
  float fur = 0.0;
#ifdef TRUNK
  int i = min(int(extra), 3);
  float t = clamp(extra - float(i), 0.0, 1.0);
  int a = i * 4;
  int b = a + 4;
  mat3 ma = mat3(uBones[a], uBones[a + 1], uBones[a + 2]);
  mat3 mb = mat3(uBones[b], uBones[b + 1], uBones[b + 2]);
  world = mix(ma * position + uBones[a + 3], mb * position + uBones[b + 3], t);
  n = normalize(mix(ma * normal, mb * normal, t));
  color = tint;
  rest = position;
  material = int(uLook + 0.5);
  if (material == 3 || material == 5) fur = uFur;
#else
  material = int(iColor.w);
  color = tint * iColor.rgb;
  vec3 p = position;
  if (uKind == 1) {
    material = int(extra + 0.5) + 20;
    color = tint;
  }
  float taper = fract(iColor.w) / 0.8;
  if (taper > 0.01) {
    // A tube: the radius changes along it, and its ends are round.
    float lengthX = length(iX);
    float radius = length(iY);
    p.yz *= mix(1.0, taper, clamp(p.x, 0.0, 1.0));
    p.x += extra * radius / max(lengthX, 1e-4);
  }
  world = iAt + iX * p.x + iY * p.y + iZ * p.z;
  n = normalize(iX * normal.x / max(dot(iX, iX), 1e-8) + iY * normal.y / max(dot(iY, iY), 1e-8) + iZ * normal.z / max(dot(iZ, iZ), 1e-8));
  rest = vec3(p.x * length(iX), p.y * length(iY), p.z * length(iZ));
  if (uKind == 1) rest = world;
  // Shells only exist where there is fur.
  // Legs carry longer tufts than a face.
  if (uShell > 0.0) fur = material == 3 ? (taper > 0.01 ? 0.018 : 0.014) : material == 5 ? 0.03 : 0.0;
#endif
  vShell = uShell;
  vColor = color;
  vMaterial = material;
  vRest = rest;
  if (uShell > 0.0) {
    if (fur <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // Hair bends down with its length.
    world += n * fur * uShell + vec3(0.0, -fur * 0.35 * uShell * uShell, 0.0);
  }
  vWorld = world;
  vNormal = n;
#ifdef SHADOW
  gl_Position = uLight * vec4(world, 1.0);
#else
  gl_Position = uView * vec4(world, 1.0);
#endif
}
