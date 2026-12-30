uniform sampler2D u_scene;
in vec2 v_uv;
out vec4 color;

void main() {
  vec2 t = 1.0 / vec2(textureSize(u_scene, 0));
  vec3 c = texture(u_scene, v_uv).rgb * 4.0;
  c += (texture(u_scene, v_uv + t * vec2(-1, 0)).rgb + texture(u_scene, v_uv + t * vec2(1, 0)).rgb + texture(u_scene, v_uv + t * vec2(0, -1)).rgb + texture(u_scene, v_uv + t * vec2(0, 1)).rgb) * 2.0;
  c += texture(u_scene, v_uv + t * vec2(-1, -1)).rgb + texture(u_scene, v_uv + t * vec2(1, -1)).rgb + texture(u_scene, v_uv + t * vec2(-1, 1)).rgb + texture(u_scene, v_uv + t * vec2(1, 1)).rgb;
  color = vec4(c / 16.0, 1.0);
}
