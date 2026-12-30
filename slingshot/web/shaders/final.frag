uniform sampler2D uScene;
in vec2 vScreen;
out vec4 color;

void main() {
  vec3 x = texture(uScene, vScreen * 0.5 + 0.5).rgb * 0.92;
  // Filmic curve.
  vec3 c = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.08);
  c *= 1.0 - 0.14 * pow(length(vScreen * vec2(0.75, 0.9)) , 3.0);
  color = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 1.0);
}
