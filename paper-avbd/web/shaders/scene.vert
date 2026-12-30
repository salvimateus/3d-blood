uniform mat4 uView;
uniform mat4 uLight;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vColor;
out vec4 vShadow;
flat out int vMaterial;

void main() {
  vec3 p, n;
  shape(p, n);
  vWorld = iPosition + turn(iTurn, p);
  vNormal = turn(iTurn, n);
  vLocal = p + iHalf * 1.7;
  vColor = iColor;
  vMaterial = int(iMaterial + 0.5);
  vShadow = uLight * vec4(vWorld + vNormal * 0.05, 1.0);
  gl_Position = uView * vec4(vWorld, 1.0);
}
