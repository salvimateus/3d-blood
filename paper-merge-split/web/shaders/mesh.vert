layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 base;
uniform vec3 model[4];
uniform vec3 tint;
uniform float shadowPass;
out vec3 world;
out vec3 facing;
out vec3 rest;
out vec3 albedo;
out float glow;

void main() {
  mat3 m = mat3(model[0], model[1], model[2]);
  world = m * position + model[3];
  // Normals of a stretched model stay correct with orthogonal columns.
  facing = m * (normal / vec3(dot(model[0], model[0]), dot(model[1], model[1]), dot(model[2], model[2])));
  rest = position;
  glow = step(3.0, base.b);
  albedo = base.r > 1.5 ? tint : vec3(base.r, base.g, base.b > 3.0 ? base.b - 3.3 : base.b);
  gl_Position = (shadowPass > 0.5 ? LIGHT : VIEW_PROJ) * vec4(world, 1.0);
}
