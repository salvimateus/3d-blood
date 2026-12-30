//#include common
in vec2 vScreen;
out vec4 color;

void main() {
  vec3 d = normalize(uForward + uRight.xyz * vScreen.x * uRight.w / uUp.w + uUp.xyz * vScreen.y / uUp.w);
  float a = atan(d.x, -d.z);
  vec3 sky = environment(vec3(d.x, max(d.y + 0.06, 0.0), d.z));
  float cloud = noise(vec3(a * 5.0 - uEye.w * 0.012, d.y * 22.0, 1.0)) * 0.6 + noise(vec3(a * 15.0, d.y * 55.0, 4.0)) * 0.4;
  sky = mix(sky, vec3(1.45, 1.0, 0.78), smoothstep(0.55, 0.85, cloud) * smoothstep(0.02, 0.12, d.y) * smoothstep(0.5, 0.2, d.y));
  // Table mountains far away, in three layers.
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float n = noise(vec3(a * (3.0 + f * 1.7) + f * 9.0, f * 4.0, 0.0));
    float top = 0.13 - f * 0.055 + smoothstep(0.42, 0.56, n) * (0.1 - f * 0.02) + noise(vec3(a * 40.0, f, 0.0)) * 0.012;
    float cover = smoothstep(0.003, -0.003, d.y - top);
    float band = noise(vec3(f, d.y * 90.0, 2.0));
    vec3 rock = mix(vec3(0.55, 0.3, 0.3), vec3(0.42, 0.19, 0.1), f * 0.5) * (0.8 + 0.4 * band);
    rock = mix(rock, vec3(1.0, 0.62, 0.45), 0.55 - f * 0.22);
    sky = mix(sky, rock, cover);
  }
  color = vec4(sky, 1.0);
}
