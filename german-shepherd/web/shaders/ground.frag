//#include common
//#include shadowing
//#include meadow
in vec3 v_world;
out vec4 color;

void main() {
  float grain = noise(vec3(v_world.xz * 6.0, 1.0)) * 0.6 + noise(vec3(v_world.xz * 2.0, 2.0)) * 0.4;
  vec3 base = meadow(v_world.xz * 0.35) * (0.55 + 0.6 * grain);
  // A gravel walk winds through the far lawn.
  float path = smoothstep(1.4, 0.9, abs(v_world.x - 6.0 - sin(v_world.z * 0.13) * 4.0));
  base = mix(base, vec3(0.30, 0.22, 0.12) * (0.7 + 0.6 * grain), path);
  vec3 light = KEY_COLOR * max(KEY.y, 0.0) + SKY_LIGHT;
  vec3 c = base * light * 0.62 * contact(v_world);
  color = vec4(to_screen(into_distance(c, v_world)), 1.0);
}
