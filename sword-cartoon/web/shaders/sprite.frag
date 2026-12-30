in vec2 v_uv;
in vec4 v_look;
out vec4 fragment;

// Kind 0 is a four pointed star, kind 1 a round halo that only adds light.
void main() {
  float r = length(v_uv);
  if (v_look.w > 0.5) {
    float halo = pow(max(1.0 - r, 0.0), 2.0);
    fragment = vec4(v_look.rgb * halo, 0.0);
    return;
  }
  vec2 a = abs(v_uv);
  float star = smoothstep(1.0, 0.75, sqrt(a.x) + sqrt(a.y));
  float core = exp(-r * r * 30.0);
  float glow = max(1.0 - r, 0.0);
  float alpha = clamp(star + core, 0.0, 1.0);
  vec3 c = mix(v_look.rgb, vec3(1.0), core);
  fragment = vec4(c * alpha + v_look.rgb * glow * glow * 0.35, alpha * 0.85);
}
