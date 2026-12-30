uniform sampler2D tracks;
in vec3 world;
out vec4 color;

float track(vec2 p) { return texture(tracks, (p + 9.0) / 18.0).r; }

void main() {
  vec2 p = world.xz;
  vec3 ray = normalize(world - EYE);
  gl_FragDepth = gl_FragCoord.z;
  if (STAGE == 4) {
    // The floor of the lab: a measuring grid, only as a reference for the eye.
    vec2 g = abs(fract(p) - 0.5);
    float line = 1.0 - smoothstep(0.0, fwidth(p.x) * 1.5, 0.5 - max(g.x, g.y));
    float fade = exp(-dot(p, p) * 0.015);
    vec3 c = mix(vec3(0.045, 0.06, 0.09), vec3(0.14, 0.2, 0.3), line) * (0.35 + 0.65 * shadow(world));
    color = vec4(tone(mix(vec3(0.02, 0.028, 0.045), c, fade)), 1.0);
    return;
  }

  vec3 dry = linear(vec3(0.93, 0.76, 0.50));
  float big = noise(vec3(p * 0.7, 1.0));
  float fine = noise(vec3(p * 17.0, 2.0));
  float speck = noise(vec3(p * 43.0, 5.0));
  float near = 1.0 - smoothstep(6.0, 22.0, distance(world, EYE));
  vec3 albedo = dry * (0.84 + big * 0.24) * (0.93 + fine * 0.15);
  albedo = mix(albedo, albedo * 0.7, smoothstep(0.76, 0.88, speck) * near);
  albedo = mix(albedo, vec3(1.0, 0.93, 0.8), smoothstep(0.82, 0.92, noise(vec3(p * 31.0, 9.0))) * 0.35 * near);

  // Ripples and the tracks of the machine.
  float e = 18.0 / 256.0;
  float t = track(p);
  vec2 slope = vec2(track(p + vec2(e, 0)) - track(p - vec2(e, 0)), track(p + vec2(0, e)) - track(p - vec2(0, e)));
  vec3 n = normalize(vec3(slope.x * 1.6 + (noise(vec3(p * 9.0, 4.0)) - 0.5) * 0.25, 1.0, slope.y * 1.6 + sin(p.y * 5.0 + big * 6.0) * 0.07));
  albedo *= 1.0 - t * 0.3;

  float line = u[10].x + noise(vec3(p.x * 1.3, TIME * 0.3, 0.0)) * 0.5;
  float wet = smoothstep(line + 2.3, line + 0.3, p.y);
  albedo *= mix(vec3(1.0), vec3(0.45, 0.42, 0.42), wet);
  vec3 c = light(albedo, n, world, 1.0, 0.0);
  float lit = shadow(world);
  vec3 half_way = normalize(SUN - ray);
  c += SUN_COLOR * pow(max(0.0, dot(n, half_way)), 140.0) * wet * 0.9 * lit;
  c += SKY * pow(1.0 - max(0.0, -ray.y), 3.0) * wet * 0.35;

  // Contact shadow under the machine.
  vec2 d = p - u[14].xy;
  float s = sin(u[14].z), k = cos(u[14].z);
  vec2 local = vec2(d.x * k - d.y * s, d.x * s + d.y * k);
  c *= 1.0 - 0.45 * smoothstep(0.55, 0.0, length(max(abs(local - vec2(0.0, 0.05)) - vec2(0.55, 0.85), 0.0)));

  if (u[15].w > 0.5) {
    vec2 m = abs(p - u[15].xy);
    float inside = step(max(m.x, m.y), u[15].z);
    float border = inside * step(u[15].z - 0.09, max(m.x, m.y));
    c = mix(c, c * vec3(0.8, 1.0, 1.25), inside * 0.4);
    float open_side = step(u[15].y + u[15].z - 0.15, p.y);
    c = mix(c, vec3(0.2, 0.6, 1.0), border * open_side * step(0.5, fract(p.x * 3.0 - TIME)) * (1.0 - u[10].z));
  }
  if (u[16].w > 0.5) {
    float inside = step(abs(p.x), u[16].x) * step(u[16].y, p.y) * step(p.y, u[16].z);
    float edge = step(u[16].x - 0.08, abs(p.x)) * inside;
    c = mix(c, c * vec3(0.8, 1.15, 0.85), inside * 0.45);
    c = mix(c, vec3(0.15, 0.85, 0.35), edge * step(0.45, fract(p.y * 1.6 + TIME)));
  }
  float ring = u[13].z;
  float wave = smoothstep(0.22, 0.0, abs(length(p - u[13].xy) - ring)) * u[13].w;
  c += vec3(1.0, 0.9, 0.7) * wave * 0.6;

  // Holes: a dark pit, pushed to the back so that grains show as they fall in.
  for (int i = 0; i < int(u[10].w); i++) {
    vec4 h = i < 2 ? u[11 + i] : u[20];
    float r = length(p - h.xy);
    vec3 rim = linear(h.w < 0.5 ? vec3(0.95, 0.14, 0.1) : h.w < 1.5 ? vec3(0.1, 0.4, 0.95) : vec3(0.12, 0.72, 0.2));
    if (r < h.z) {
      vec2 deep = p - h.xy + ray.xz / max(-ray.y, 0.5) * 0.32;
      c = mix(vec3(0.004, 0.002, 0.001), dry * 0.12, smoothstep(h.z * 0.7, h.z * 1.2, length(deep)));
      gl_FragDepth = 0.9999999;
    } else if (r < h.z + 0.16) {
      c = mix(c, rim * (0.5 + lit), smoothstep(h.z + 0.16, h.z + 0.11, r));
    }
  }
  color = vec4(tone(c), 1.0);
}
