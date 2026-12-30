//#include common
in vec2 vScreen;
out vec4 color;

float ridge(float a, float seed) {
  return noise(vec3(a * 3.0, seed, 0.0)) * 0.65 + noise(vec3(a * 8.0, seed, 4.0)) * 0.25 + noise(vec3(a * 23.0, seed, 9.0)) * 0.06;
}

void main() {
  // The same lens as the camera: 3.078 is the cotangent of half of its angle.
  vec3 d = normalize(uForward + uRight.xyz * vScreen.x * uRight.w / 3.078 + uUp * vScreen.y / 3.078);
  float a = atan(d.x, -d.z);
  // The horizon sits higher than a real one, so that the land fills the back of the diorama.
  float h = d.y + 0.135;
  // An evening sky: gold at the horizon, then rose, violet and a deep blue.
  vec3 sky = mix(vec3(1.5, 0.78, 0.3), vec3(1.0, 0.45, 0.42), smoothstep(0.02, 0.085, h));
  sky = mix(sky, vec3(0.34, 0.3, 0.68), smoothstep(0.07, 0.17, h));
  sky = mix(sky, vec3(0.06, 0.17, 0.52), smoothstep(0.15, 0.36, h));
  sky += SUN * pow(max(dot(d, LIGHT), 0.0), 8.0) * 0.14;
  // Heaps of cloud with a lit rim and a violet belly.
  for (int i = 0; i < 2; i++) {
    float level = i == 0 ? 0.115 : 0.215;
    vec2 q = vec2(a * (i == 0 ? 7.0 : 4.5) - uEye.w * (0.012 + 0.006 * float(i)) + float(i) * 3.7, (h - level) * (i == 0 ? 34.0 : 24.0));
    float heap = noise(vec3(q.x, float(i) * 5.0, 0.0)) - 0.42;
    float puff = heap * 3.2 - q.y * (q.y > 0.0 ? 1.0 : 2.6) + (noise(vec3(q * vec2(3.0, 2.2), 1.0)) - 0.5) * 1.3 + (noise(vec3(q * vec2(8.0, 6.0), 4.0)) - 0.5) * 0.5 - 0.35;
    float cover = smoothstep(0.0, 0.22, puff);
    vec3 tone = mix(vec3(0.62, 0.3, 0.52), vec3(1.7, 1.05, 0.72), smoothstep(-0.55, 0.55, q.y + (noise(vec3(q * 4.0, 9.0)) - 0.5) * 0.6));
    sky = mix(sky, tone, cover * 0.93);
  }
  vec3 result = sky;
  // Far blue mountains, then three lines of hills that come closer and greener.
  vec3 tones[4] = vec3[4](vec3(0.45, 0.42, 0.62), vec3(0.34, 0.37, 0.4), vec3(0.22, 0.31, 0.17), vec3(0.13, 0.23, 0.08));
  float bases[4] = float[4](0.045, 0.018, -0.008, -0.04);
  float heights[4] = float[4](0.1, 0.065, 0.05, 0.035);
  for (int i = 0; i < 4; i++) {
    float top = bases[i] + heights[i] * ridge(a + float(i) * 1.7, float(i) * 7.3);
    // Round tree tops on the nearer hills.
    if (i > 1) top += 0.006 * noise(vec3(a * 190.0, float(i), 1.0)) * step(0.55, noise(vec3(a * 21.0, float(i), 6.0)));
    float cover = smoothstep(0.0016, -0.0016, h - top);
    vec3 tone = tones[i] * (0.85 + 0.3 * noise(vec3(a * 30.0, h * 90.0, float(i)))) * (0.8 + 0.6 * smoothstep(-0.07, 0.0, h - top));
    tone = mix(tone, HORIZON * 0.85, 0.42 - float(i) * 0.12);
    result = mix(result, tone, cover);
  }
  color = vec4(result, 1000.0);
}
