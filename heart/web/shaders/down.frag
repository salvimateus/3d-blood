uniform sampler2D u_scene;
uniform float u_threshold;
in vec2 v_uv;
out vec4 color;

void main() {
  vec2 t = 1.0 / vec2(textureSize(u_scene, 0));
  vec3 c = texture(u_scene, v_uv).rgb * 4.0;
  c += texture(u_scene, v_uv + t * vec2(-1, -1)).rgb + texture(u_scene, v_uv + t * vec2(1, -1)).rgb;
  c += texture(u_scene, v_uv + t * vec2(-1, 1)).rgb + texture(u_scene, v_uv + t * vec2(1, 1)).rgb;
  c /= 8.0;
  float bright = max(c.r, max(c.g, c.b));
  c *= max(bright - u_threshold, 0.0) / max(bright, 1e-4);
  color = vec4(min(c, vec3(6.0)), 1.0);
}
