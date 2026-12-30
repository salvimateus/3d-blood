in vec3 world;
in vec3 facing;
in vec3 rest;
in vec3 albedo;
in float glow;
out vec4 color;

void main() {
  if (world.y < -0.04 && max(abs(world.x), abs(world.z)) < 8.99) discard;
  vec3 n = normalize(facing);
  vec3 ray = normalize(world - EYE);
  vec3 a = linear(clamp(albedo, 0.0, 1.0));
  if (glow > 0.5) {
    float face = max(0.0, -dot(n, ray));
    color = vec4(tone(a * (1.3 + face * face * 2.2)), 1.0);
    return;
  }
  float grain = noise(rest * 22.0);
  // The castle is pressed sand with brick courses; the rest is used toy plastic.
  bool sandy = abs(albedo.r - 0.80) < 0.01 && abs(albedo.g - 0.60) < 0.01;
  float rough = 0.0;
  if (sandy) {
    a *= 0.78 + grain * 0.44;
    float course = fract(rest.y * 9.0);
    float column = fract((rest.x + rest.z) * 4.5 + step(1.0, mod(rest.y * 9.0, 2.0)) * 0.5);
    float groove = max(1.0 - smoothstep(0.0, 0.14, course), (1.0 - smoothstep(0.0, 0.07, column)) * 0.8);
    a *= 1.0 - groove * 0.38 * (1.0 - abs(n.y));
  } else {
    float scratch = smoothstep(0.78, 0.9, noise(rest * vec3(55.0, 9.0, 13.0))) + smoothstep(0.8, 0.92, noise(rest * vec3(11.0, 49.0, 9.0) + 9.0));
    a *= 0.93 + noise(rest * 4.0) * 0.14;
    a = mix(a, a * 1.5 + 0.04, min(scratch, 1.0) * 0.18);
    // Dust of the beach low on the machine.
    float dust = smoothstep(0.4, 0.0, world.y) * (0.5 + 0.5 * noise(rest * 5.0 + 3.0));
    a = mix(a, linear(vec3(0.82, 0.66, 0.44)), dust * 0.22);
    rough = max(dust, scratch * 0.5);
  }
  float open = mix(0.55, 1.0, smoothstep(-0.1, 0.55, world.y + max(n.y, 0.0)));
  vec3 c = light(a, n, world, open, 0.2);
  if (!sandy) {
    vec3 half_way = normalize(SUN - ray);
    float lit = shadow(world + n * 0.03);
    float shine = max(0.0, dot(n, half_way));
    c += SUN_COLOR * (pow(shine, 70.0) * 0.55 + pow(shine, 9.0) * 0.07) * lit * (1.0 - rough * 0.8);
    c += SKY * pow(1.0 - max(0.0, -dot(n, ray)), 3.0) * 0.3 * (1.0 - rough * 0.5);
  }
  color = vec4(tone(c), 1.0);
}
