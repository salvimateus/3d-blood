#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_scene;
out vec4 color;

void main() {
  vec3 c = texture(u_scene, v_uv).rgb;
  vec2 d = v_uv - 0.5;
  c *= 1.0 - dot(d, d) * 0.55;
  // Filmic curve.
  c *= 1.08;
  c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(c, 1.0);
}
