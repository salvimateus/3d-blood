//#include common
//#include shadowing
//#include meadow
uniform float u_mesh;
in vec3 v_world;
in vec3 v_normal;
in vec3 v_color;
in vec3 v_local;
flat in vec2 v_what;
out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(EYE - v_world);
  int mesh = int(u_mesh + 0.5);
  vec3 albedo = v_color;
  if (mesh == 1) {
    // The seam of a tennis ball.
    vec3 d = normalize(v_local);
    float seam = abs(d.y - 0.42 * sin(2.0 * atan(d.z, d.x)));
    albedo = mix(albedo * (0.8 + 0.4 * noise(v_local * 160.0)), vec3(0.75, 0.78, 0.68), smoothstep(0.075, 0.045, seam));
  } else if (mesh >= 3) {
    albedo *= 0.7 + 0.6 * noise(v_world * (mesh == 4 ? 6.0 : 9.0));
    if (mesh == 4) n = normalize(n + (vec3(noise(v_world * 9.0), noise(v_world * 9.0 + 7.0), noise(v_world * 9.0 + 13.0)) - 0.5) * 1.2);
  }
  float lit = mesh >= 3 ? 1.0 : sunlight(v_world + n * 0.03, 0.0015, 0.0008);
  float wrap = max(dot(n, KEY) * 0.75 + 0.25, 0.0);
  vec3 c = albedo * (KEY_COLOR * wrap * mix(0.3, 1.0, lit) + ambient_light(n) * 0.9);
  if (mesh < 2) {
    // Collectibles glow a little, so that they read from afar.
    float fresnel = pow(1.0 - max(dot(n, view), 0.0), 2.0);
    c += albedo * 0.28 + vec3(1.0, 0.75, 0.30) * fresnel * 0.9 + environment(reflect(-view, n)) * 0.06;
  }
  if (mesh == 2 && v_what.y > 0.5 && v_color.r > 0.4 && v_color.g < 0.1) c = vec3(0.08, 0.45, 0.06) * (KEY_COLOR * wrap + ambient_light(n));
  color = vec4(to_screen(into_distance(c, v_world)), 1.0);
}
