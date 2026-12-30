//#include common
in vec2 vAt;
in vec4 vColor;
in float vSeed;
flat in int vKind;
out vec4 color;

void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  if (vKind == 0) {
    float puff = smoothstep(1.0, 0.25, r + (noise(vec3(vAt * 2.4, vSeed)) - 0.5) * 0.7);
    float a = clamp(puff * vColor.a, 0.0, 1.0);
    color = vec4(vColor.rgb * vColor.rgb * (1.15 + 0.3 * vAt.y) * a, a);
  } else if (vKind == 2) {
    color = vec4(vColor.rgb * 5.0 * smoothstep(1.0, 0.0, r) * vColor.a, 0.0);
  } else if (vKind == 5) {
    color = vec4(vColor.rgb * 1.8 * smoothstep(0.12, 0.0, abs(r - 0.86)) * vColor.a, 0.0);
  } else {
    float a = smoothstep(1.0, 0.75, r) * vColor.a;
    color = vec4(vColor.rgb * vColor.rgb * (1.3 + 0.6 * vAt.y) * a, a);
  }
}
