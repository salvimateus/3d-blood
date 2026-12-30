uniform vec4 u[30];
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
in vec2 v_uv;
out vec4 color;

// Narkowicz fit of the ACES filmic curve.
vec3 filmic(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec3 c = texture(u_scene, v_uv).rgb + texture(u_bloom, v_uv).rgb * u[10].z * 0.35;
  vec2 p = v_uv - 0.5;
  c *= mix(1.0, smoothstep(0.92, 0.18, length(p * vec2(1.0, 0.9))), u[10].w * 0.8);
  c = filmic(c * u[10].y);
  c = pow(c, vec3(1.0 / 2.2));
  float grain = fract(sin(dot(gl_FragCoord.xy + fract(u[8].w) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
  color = vec4(c + (grain - 0.5) / 160.0, 1.0);
}
