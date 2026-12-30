precision highp float;
uniform sampler2D u_scene;
in vec2 v_uv;
out vec4 color;

vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec2 texel = 1.0 / vec2(textureSize(u_scene, 0));
  vec3 c = texture(u_scene, v_uv).rgb;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 14; i++) {
    float a = float(i) * 2.39996;
    float r = 3.0 + 2.2 * float(i);
    glow += max(texture(u_scene, v_uv + vec2(cos(a), sin(a)) * r * texel).rgb - 1.3, 0.0);
  }
  c += glow * 0.045;
  vec2 d = v_uv - 0.5;
  c *= 1.0 - 1.05 * dot(d, d);
  color = vec4(pow(film(c * 0.95), vec3(1.0 / 2.2)), 1.0);
}
