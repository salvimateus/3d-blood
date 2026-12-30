layout(location = 0) in vec4 sphere;
layout(location = 1) in vec4 paint;
layout(location = 2) in float seed;
uniform float shadowPass;
out vec3 world;
flat out vec4 ball;
flat out vec4 look;
flat out float mark;

const vec2 CORNERS[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(-1, 1), vec2(-1, 1), vec2(1, -1), vec2(1, 1));

float roll(float k) { return fract(sin(seed * 0.0137 + k * 17.31) * 43758.5453); }

void main() {
  vec2 corner = CORNERS[gl_VertexID % 6];
  int small = gl_VertexID / 6;
  int kind = int(paint.a);
  vec3 center = sphere.xyz;
  float r = sphere.w * 1.04;
  look = paint;
  mark = seed + float(small) * 131.0;
  if (kind == 0) {
    // Sand: a core and six small grains at fixed places around it.
    if (small == 0) {
      r = sphere.w * 0.68;
    } else {
      float k = float(small);
      float turn = (k + roll(k) * 0.8) * 1.047;
      float height = roll(k + 7.0) * 1.7 - 0.7;
      vec3 way = vec3(cos(turn), height, sin(turn));
      center += normalize(way) * sphere.w * (0.75 + 0.55 * roll(k + 13.0));
      r = sphere.w * (0.26 + 0.24 * roll(k + 19.0));
      center.y = max(center.y, r * 0.8);
      look.rgb *= 0.9 + 0.2 * roll(k + 23.0);
    }
  } else if (small > 0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 toward = shadowPass > 0.5 ? SUN : normalize(EYE - center);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.001), toward));
  vec3 up = cross(toward, side);
  world = center + toward * r + (side * corner.x + up * corner.y) * r * 1.18;
  ball = vec4(center, r);
  gl_Position = (shadowPass > 0.5 ? LIGHT : VIEW_PROJ) * vec4(world, 1.0);
}
