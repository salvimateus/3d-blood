#version 300 es
layout(location = 0) in vec3 position;
layout(location = 3) in vec2 kind;

uniform mat4 lightViewProj;
uniform mat4 parts[24];

void main() {
  gl_Position = lightViewProj * parts[int(kind.y + 0.5)] * vec4(position, 1.0);
}
