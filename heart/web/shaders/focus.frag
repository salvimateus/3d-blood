// Depth of field: a gather over a spiral, sized by the circle of confusion.
// The spiral turns from pixel to pixel; smooth.frag then removes the grain that this leaves.
uniform vec4 u[30];
uniform sampler2D u_scene;
in vec2 v_uv;
out vec4 color;

float confusion(float depth, float scale) {
  float off = max(abs(depth - u[18].x) - 1.15, 0.0);
  return min(u[11].w * off / max(depth, 0.5), 16.0) * scale;
}

void main() {
  vec2 size = vec2(textureSize(u_scene, 0));
  float scale = size.y / 1080.0;
  vec4 center = texture(u_scene, v_uv);
  // The multisample resolve mixes depths on a silhouette, so take the nearest one around.
  vec2 texel = 2.0 / size;
  float nearest = min(center.a, min(
    min(texture(u_scene, v_uv + vec2(texel.x, 0.0)).a, texture(u_scene, v_uv - vec2(texel.x, 0.0)).a),
    min(texture(u_scene, v_uv + vec2(0.0, texel.y)).a, texture(u_scene, v_uv - vec2(0.0, texel.y)).a)));
  center.a = nearest;
  float own = confusion(nearest, scale);
  vec3 sum = center.rgb;
  float total = 1.0;
  float spread = own;
  float reach = 16.0 * scale;
  float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 1; i < 72; i++) {
    float r = sqrt(float(i) / 72.0) * reach;
    float a = float(i) * 2.39996 + turn;
    vec4 s = texture(u_scene, v_uv + vec2(cos(a), sin(a)) * r / size);
    float blur = confusion(s.a, scale);
    // What lies behind cannot spread over a sharp foreground.
    if (s.a > center.a) blur = min(blur, own * 1.5);
    float w = smoothstep(r - 1.5, r + 1.5, blur);
    sum += mix(sum / total, s.rgb, w);
    total += 1.0;
    spread += w * blur / 24.0;
  }
  // Alpha carries the radius that the next pass has to smooth.
  color = vec4(sum / total, max(own, min(spread, reach)));
}
