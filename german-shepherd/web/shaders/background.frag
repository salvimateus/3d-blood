//#include common
in vec3 v_ray;
out vec4 color;

float cloud_noise(vec2 p) {
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 4; i++) {
    sum += noise(vec3(p, 0.5)) * amp;
    p = p * 2.13 + 17.0;
    amp *= 0.5;
  }
  return sum;
}

// A clear afternoon: blue sky, soft white clouds, the sun and two ranges of hills.
void main() {
  vec3 d = normalize(v_ray);
  float around = atan(d.z, d.x);
  vec3 c = mix(HORIZON, vec3(0.20, 0.45, 0.93), smoothstep(-0.02, 0.30, d.y));
  c = mix(c, vec3(0.075, 0.22, 0.70), smoothstep(0.25, 0.75, d.y));

  float warm = max(dot(d, KEY), 0.0);
  c += vec3(1.0, 0.72, 0.35) * pow(warm, 24.0) * 0.45 + vec3(1.0, 0.92, 0.72) * smoothstep(0.9985, 0.9993, warm) * 3.0;

  if (d.y > 0.0) {
    vec2 sheet = d.xz / (d.y + 0.16) * 1.4 + vec2(TIME * 0.008, 0.0);
    float body = cloud_noise(sheet);
    float cover = smoothstep(0.50, 0.72, body) * smoothstep(0.0, 0.12, d.y);
    // The side toward the sun is brighter than the belly.
    float shade = smoothstep(0.45, 0.85, cloud_noise(sheet + KEY.xz * 0.18));
    vec3 white = mix(vec3(1.25, 1.22, 1.16), vec3(0.66, 0.72, 0.86), shade);
    c = mix(c, white, cover * 0.93);
  }

  float ring = 3.0;
  vec3 on = vec3(cos(around) * ring, 0.0, sin(around) * ring);
  float far = 0.035 + 0.085 * noise(on * 1.1 + 3.0) + 0.018 * noise(on * 5.0);
  float near = -0.012 + 0.075 * noise(on * 1.9 + 11.0) + 0.012 * noise(on * 9.0);
  c = mix(c, vec3(0.30, 0.47, 0.66), smoothstep(far + 0.003, far - 0.003, d.y));
  vec3 woods = mix(vec3(0.12, 0.27, 0.20), vec3(0.24, 0.42, 0.22), noise(vec3(around * 60.0, d.y * 130.0, 2.0)));
  c = mix(c, woods, smoothstep(near + 0.002, near - 0.002, d.y));
  c = mix(c, HORIZON * 0.86, smoothstep(0.004, -0.035, d.y));
  color = vec4(to_screen(c), 1.0);
}
