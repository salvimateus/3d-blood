uniform float sheet;
in vec3 world;
out vec4 color;

float waves(vec2 p) {
  return noise(vec3(p * 0.9 + vec2(TIME * 0.25, 0.0), TIME * 0.2)) * 0.6 + noise(vec3(p * 2.6 - vec2(0.0, TIME * 0.45), TIME * 0.35)) * 0.4;
}

void main() {
  vec2 p = world.xz;
  float e = 0.12;
  float h = waves(p);
  vec3 n = normalize(vec3((h - waves(p + vec2(e, 0.0))) * 1.6, 1.0, (h - waves(p + vec2(0.0, e))) * 1.6));
  vec3 ray = normalize(world - EYE);
  float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, -dot(ray, n)), 4.0);
  vec3 mirror = mix(vec3(0.75, 0.86, 0.98), SKY, max(0.0, reflect(ray, n).y));
  float glint = pow(max(0.0, dot(reflect(ray, n), SUN)), 220.0);
  if (sheet > 0.5) {
    // The shallow water that covers the platform, with foam along its front.
    float line = u[10].x + noise(vec3(p.x * 1.3, TIME * 0.3, 0.0)) * 0.5;
    float depth = line - p.y;
    if (depth < 0.0) discard;
    float foam = smoothstep(0.35, 0.0, depth) * step(0.4, noise(vec3(p * 6.0, TIME * 1.5))) + smoothstep(0.09, 0.0, depth);
    vec3 c = mix(linear(vec3(0.25, 0.82, 0.80)), linear(vec3(0.02, 0.35, 0.55)), smoothstep(0.0, 3.0, depth));
    c = mix(c, mirror, fresnel) + SUN_COLOR * glint * 2.0;
    c = mix(c, vec3(1.0), clamp(foam, 0.0, 1.0));
    color = vec4(tone(c), clamp(0.25 + depth * 0.25 + foam, 0.0, 0.82));
    return;
  }
  float shore = max(abs(p.x), abs(p.y)) - 9.2;
  vec3 c = mix(linear(vec3(0.10, 0.70, 0.72)), linear(vec3(0.01, 0.20, 0.45)), smoothstep(0.0, 9.0, shore));
  c = mix(c, mirror, fresnel * 0.8) + SUN_COLOR * glint * 2.0;
  float foam = smoothstep(0.55, 0.0, shore - sin(TIME * 1.3 + (p.x + p.y) * 0.7) * 0.15) * step(0.42, noise(vec3(p * 4.0, TIME)));
  c = mix(c, vec3(0.95), foam);
  c = mix(c, vec3(0.55, 0.7, 0.9), smoothstep(25.0, 80.0, length(p)));
  color = vec4(tone(c), 1.0);
}
