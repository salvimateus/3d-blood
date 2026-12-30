uniform sampler2D heights;
uniform float shadowPass;
out vec3 world;

void main() {
  float side = float(textureSize(heights, 0).x);
  ivec2 at = ivec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1));
  float h = texelFetch(heights, at, 0).r;
  vec2 p = vec2(at) / (side - 1.0) * 18.0 - 9.0;
  // Empty cells stay under the ground.
  world = vec3(p.x, h > 0.02 ? h - 0.012 : -0.03, p.y);
  gl_Position = (shadowPass > 0.5 ? LIGHT : VIEW_PROJ) * vec4(world, 1.0);
}
