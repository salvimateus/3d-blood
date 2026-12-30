// Second pass of the depth of field: a small disc that fills the gaps between the gather samples.
uniform sampler2D u_scene;
in vec2 v_uv;
out vec4 color;

void main() {
  vec2 texel = 1.0 / vec2(textureSize(u_scene, 0));
  vec4 center = texture(u_scene, v_uv);
  float radius = center.a * 0.3;
  if (radius < 0.4) {
    color = vec4(center.rgb, 1.0);
    return;
  }
  vec3 sum = center.rgb;
  float total = 1.0;
  for (int i = 0; i < 20; i++) {
    float r = sqrt((float(i) + 0.5) / 20.0) * radius;
    float a = float(i) * 2.39996;
    vec4 s = texture(u_scene, v_uv + vec2(cos(a), sin(a)) * r * texel);
    // Sharp neighbors stay out, so that the heart keeps its edge.
    float w = clamp(s.a / max(center.a, 1e-3), 0.0, 1.0);
    sum += s.rgb * w;
    total += w;
  }
  color = vec4(sum / total, 1.0);
}
