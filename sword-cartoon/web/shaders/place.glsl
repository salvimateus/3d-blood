layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 color;
layout(location = 3) in vec4 look;
uniform float u_moving;

// World position of the vertex: the sword follows its pose and the grass sways.
vec3 place() {
  if (u_moving > 0.5) return (SWORD * vec4(position, 1.0)).xyz;
  vec3 p = position;
  if (abs(look.x - 5.0) < 0.5) {
    float bend = look.w * look.w;
    float time = u[12].w;
    p.x += bend * (0.022 * sin(time * 1.7 + position.z * 3.0 + position.x * 2.0) - u[15].w * 0.12);
    p.z += bend * 0.016 * sin(time * 1.3 + position.x * 4.0);
  }
  return p;
}
