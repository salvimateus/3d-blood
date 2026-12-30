//#include common
in vec3 v_world;
in vec3 v_normal;

out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u[8].xyz - v_world);
  float grazing = 1.0 - abs(dot(n, view));
  float edge = pow(grazing, 2.5);
  vec3 reflected = tone(environment(reflect(-view, n), 0.04));
  float spot = smoothstep(0.984, 0.994, dot(n, normalize(KEY + view))) * 0.85;
  float streak = smoothstep(0.03, 0.0, abs(dot(n, normalize(vec3(0.85, -0.25, 0.45))) - 0.55)) * 0.35;
  // Premultiplied: the tint covers a little, the reflections add light.
  float alpha = 0.07 + edge * 0.5;
  color = vec4(vec3(0.55, 0.85, 1.0) * alpha * 0.7 + reflected * edge * 0.45 + vec3(spot + streak), alpha);
}
