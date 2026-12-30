uniform sampler2D u_scene;
//#include tune
in vec2 v_ndc;
out vec4 color;

vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec2 uv = v_ndc * 0.5 + 0.5;
  vec2 texel = 1.0 / vec2(textureSize(u_scene, 0));
  vec3 c = texture(u_scene, uv).rgb;
  // A wide, cheap bloom of the brightest highlights.
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996;
    float r = 3.0 + 1.6 * float(i);
    glow += max(texture(u_scene, uv + vec2(cos(a), sin(a)) * r * texel).rgb - 1.6, 0.0);
  }
  c += glow * 0.035;
  c *= 1.0 - 0.16 * dot(v_ndc * 0.6, v_ndc * 0.6);
  color = vec4(pow(film(c * EXPOSURE), vec3(1.0 / 2.2)), 1.0);
}
