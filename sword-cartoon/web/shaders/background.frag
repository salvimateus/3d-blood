//#include common

in vec2 v_uv;
out vec4 fragment;

void main() {
  float aspect = u[16].w;
  vec3 c = mix(vec3(0.99, 0.87, 0.66), vec3(0.66, 0.88, 0.95), smoothstep(0.02, 0.52, v_uv.y));
  c = mix(c, vec3(0.34, 0.56, 0.92), smoothstep(0.45, 1.05, v_uv.y));
  vec2 p = (v_uv - vec2(0.5, 0.55)) * vec2(max(aspect, 0.75), 1.0);
  float r = length(p);
  // Broad, very soft sun rays turning slowly behind the sword.
  float a = atan(p.y, p.x) + u[12].w * 0.025;
  float rays = smoothstep(-0.25, 0.25, sin(a * 14.0));
  c = mix(c, vec3(1.0, 0.98, 0.88), rays * 0.11 * smoothstep(0.08, 0.3, r) * (1.0 - smoothstep(0.3, 0.85, r)));
  c = mix(c, vec3(1.0, 0.96, 0.84), 0.6 * exp(-r * r * 9.0));
  c *= 1.0 - 0.22 * smoothstep(0.45, 1.1, r) * vec3(0.8, 0.9, 0.35);
  // Break the banding of the gradient.
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  fragment = vec4(c, 1.0);
}
