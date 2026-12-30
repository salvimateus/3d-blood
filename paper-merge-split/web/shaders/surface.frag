uniform sampler2D heights;
in vec3 world;
out vec4 color;

float height(vec2 p) { return texture(heights, (p + 9.0) / 18.0 * (191.0 / 192.0) + 0.5 / 192.0).r; }

void main() {
  vec2 p = world.xz;
  float h = height(p);
  if (h < 0.045) discard;
  float e = 18.0 / 191.0;
  vec3 n = normalize(vec3(height(p - vec2(e, 0.0)) - height(p + vec2(e, 0.0)), 2.0 * e, height(p - vec2(0.0, e)) - height(p + vec2(0.0, e))));
  // Grit: a grain sized bump and speckle, so that the surface reads as loose sand.
  vec3 q = world * 17.0;
  float grit = noise(q);
  n = normalize(n + (vec3(noise(q + 7.0), noise(q + 13.0), noise(q + 23.0)) - 0.5) * 0.9);
  vec3 albedo = linear(vec3(0.90, 0.68, 0.37)) * (0.82 + grit * 0.36);
  float speck = noise(world * 41.0);
  albedo *= 1.0 - smoothstep(0.7, 0.86, speck) * 0.3;
  albedo = mix(albedo, vec3(0.9, 0.72, 0.45), smoothstep(0.8, 0.92, noise(world * 29.0 + 5.0)) * 0.5);

  float line = u[10].x + noise(vec3(p.x * 1.3, TIME * 0.3, 0.0)) * 0.5;
  float wet = smoothstep(line + 2.3, line + 0.3, p.y);
  albedo *= mix(vec3(1.0), vec3(0.42, 0.38, 0.37), wet);
  vec3 ray = normalize(world - EYE);
  float open = mix(0.72, 1.0, smoothstep(0.02, 0.45, h));
  vec3 c = light(albedo, n, world, open, 0.2);
  vec3 half_way = normalize(SUN - ray);
  c += SUN_COLOR * pow(max(0.0, dot(n, half_way)), 90.0) * wet * 0.5 * shadow(world + n * 0.03);
  color = vec4(tone(c), 1.0);
}
