#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 color;
layout(location = 3) in vec2 kind;

uniform mat4 viewProj;
uniform mat4 lightViewProj;
uniform mat4 parts[24];

out vec3 vWorld;
out vec3 vLocal;
out vec3 vNormal;
out vec3 vColor;
out vec4 vLight;
flat out int vMaterial;

void main() {
  mat4 model = parts[int(kind.y + 0.5)];
  vec4 world = model * vec4(position, 1.0);
  vWorld = world.xyz;
  vLocal = position;
  vNormal = mat3(model) * normal;
  vColor = color;
  vMaterial = int(kind.x + 0.5);
  vLight = lightViewProj * vec4(world.xyz + normalize(vNormal) * 0.012, 1.0);
  gl_Position = viewProj * world;
}
