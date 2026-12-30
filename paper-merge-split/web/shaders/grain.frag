in vec3 world;
flat in vec4 ball;
flat in vec4 look;
flat in float mark;
out vec4 color;

void main() {
  vec3 ray = normalize(world - EYE);
  vec3 oc = EYE - ball.xyz;
  float b = dot(oc, ray);
  float miss = sqrt(max(0.0, dot(oc, oc) - b * b));
  float edge = fwidth(miss);
  float cover = 1.0 - smoothstep(ball.w - edge, ball.w + edge * 0.2, miss);
  if (cover <= 0.01) discard;
  float h = max(0.0, b * b - dot(oc, oc) + ball.w * ball.w);
  vec3 p = EYE + ray * (-b - sqrt(h));
  vec3 n = normalize(p - ball.xyz);
  vec4 clip = VIEW_PROJ * vec4(p, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;

  int kind = int(look.a);
  float ao = fract(look.a);
  vec3 albedo = linear(look.rgb);
  vec3 local = n * 3.0 + vec3(look.r * 53.0, look.g * 91.0, ball.w * 700.0);
  float wrap = 0.25;
  float gloss = 0.08, power = 12.0;
  if (kind == 0) {
    float grit = noise(local * 2.4);
    albedo *= 0.82 + grit * 0.36;
    n = normalize(n + (vec3(noise(local * 2.0), noise(local * 2.0 + 7.0), noise(local * 2.0 + 13.0)) - 0.5) * 0.55);
  } else if (kind == 2) {
    float lump = noise(local * 1.3);
    n = normalize(n + (vec3(noise(local * 1.3 + 3.0), lump, noise(local * 1.3 + 9.0)) - 0.5) * 1.5);
    albedo = mix(albedo, linear(vec3(0.98, 0.66, 0.2)), smoothstep(0.62, 0.8, noise(local * 0.9 + 4.0)));
    wrap = 0.6;
  } else if (kind == 1) {
    // A round candy with white swirl stripes about its own axis.
    vec3 axis = normalize(vec3(sin(mark * 1.3), 0.6 + 0.4 * sin(mark * 0.7), cos(mark * 1.9)));
    vec3 a = normalize(cross(axis, vec3(0.31, 0.2, 0.93)));
    float turn = atan(dot(n, cross(axis, a)), dot(n, a)) / 6.2831853;
    float wave = sin((turn * 5.0 + dot(n, axis) * 1.4) * 6.2831853);
    float stripe = smoothstep(-0.15, 0.15, wave - 0.35) * smoothstep(0.96, 0.82, abs(dot(n, axis)));
    albedo = mix(albedo * 1.1, vec3(0.88, 0.86, 0.82), stripe);
    gloss = 1.1;
    power = 120.0;
    wrap = 0.45;
  } else {
    gloss = 0.25;
    power = 30.0;
  }
  // Occlusion from the grains above and from the ground below.
  float ground = STAGE == 4 ? 1.0 : mix(0.5, 1.0, smoothstep(-0.2, 1.0, n.y + (p.y - ball.w) * 6.0));
  float open = (1.0 - ao * 0.85) * ground;
  vec3 c = light(albedo, n, p, open, wrap);
  float lit = shadow(p + n * 0.03);
  c *= mix(1.0, 0.82, ao * (1.0 - lit));
  vec3 half_way = normalize(SUN - ray);
  c += SUN_COLOR * pow(max(0.0, dot(n, half_way)), power) * gloss * lit;
  c += SKY * pow(1.0 - max(0.0, -dot(n, ray)), 3.0) * (kind == 1 ? 0.4 : 0.1) * open;
  color = vec4(tone(c), cover);
}
