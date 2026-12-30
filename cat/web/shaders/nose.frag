//#include common
in vec3 v_world;
in vec3 v_normal;
in vec4 v_look;
in float v_ao;
out vec4 color;

void main() {
  vec3 p = v_look.xyz;
  vec3 n = normalize(v_normal);
  vec3 view = normalize(EYE - v_world);
  vec3 albedo = u[18].rgb * (0.92 + 0.16 * noise(p * 420.0));
  albedo = mix(albedo, u[18].rgb * 1.5 + 0.08, smoothstep(-0.135, -0.118, p.y) * 0.35);
  // Nostrils, the line down the middle and a darker rim.
  float nostril = length((vec2(abs(p.x), p.y) - vec2(0.029, -0.146)) * mat2(0.85, -0.53, 0.53, 0.85) / vec2(0.012, 0.0065));
  albedo = mix(albedo, vec3(0.12, 0.018, 0.02), smoothstep(1.15, 0.75, nostril));
  albedo *= 1.0 - smoothstep(0.0038, 0.0012, abs(p.x)) * smoothstep(-0.148, -0.160, p.y) * 0.6;
  vec3 lit = albedo * diffuse_light(n) * mix(0.75, 1.0, v_ao);
  lit += KEY_COLOR * pow(max(dot(n, normalize(KEY + view)), 0.0), 38.0) * 0.35;
  lit += RIM_COLOR * pow(1.0 - max(dot(n, view), 0.0), 3.0) * 0.12;
  color = vec4(to_screen(lit), 1.0);
}
