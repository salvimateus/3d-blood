//#include common
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 tint;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vTint;

void main() {
  vWorld = position;
  vNormal = normal;
  vTint = tint;
#ifdef SHADOW
  gl_Position = uLight * vec4(position, 1.0);
#else
  gl_Position = uView * vec4(position, 1.0);
#endif
}
