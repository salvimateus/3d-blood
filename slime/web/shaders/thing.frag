//#include common
in vec3 v_position;
in vec3 v_normal;
in vec3 v_color;
in float v_shine;
in float v_inside;
out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  if (dot(n, view) < 0.0) n = -n;
  if (v_shine < 0.0) {
    color = vec4(v_color * 1.8, length(v_position - u_eye));
    return;
  }
  float shadow = mix(contactShadow(v_position + n * 0.12, n), 1.0, max(v_inside, 0.55));
  float ground = mix(0.45, 1.0, smoothstep(0.0, 0.3, v_position.y + n.y * 0.25));
  vec3 lit = v_color * lighting(v_position, n, shadow) * shadow * mix(ground, 1.0, v_inside);
  // Things in the body catch its colored light, so that they are easy to see.
  lit += v_color * v_inside * (0.38 + u_glow * 0.12) * (0.5 + 0.5 * n.y);
  vec3 half_ = normalize(view + MOON);
  lit += vec3(1.0) * pow(max(dot(n, half_), 0.0), 20.0 + v_shine * 90.0) * v_shine * 0.9;
  float metal = smoothstep(0.85, 1.0, v_shine);
  lit += environment(reflect(-view, n)) * (0.04 + 0.35 * v_shine * pow(1.0 - max(dot(n, view), 0.0), 3.0) + metal * 0.35) * mix(vec3(1.0), v_color * 2.0, metal);
  lit += v_color * pow(1.0 - max(dot(n, view), 0.0), 2.0) * 0.18;
  color = vec4(lit, length(v_position - u_eye));
}
