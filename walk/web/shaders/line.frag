in vec2 vAt;
in float vLength;
in float vRadius;
in vec4 vColor;
out vec4 color;
void main() {
  float d = length(vec2(vAt.x - clamp(vAt.x, 0.0, vLength), vAt.y));
  // A bright core inside a soft halo.
  float core = smoothstep(vRadius * 0.75, vRadius * 0.35, d);
  float halo = exp(-d / vRadius * 1.8) * 0.22;
  float hot = smoothstep(vRadius * 0.35, 0.0, d);
  vec3 light = vColor.rgb * (core * 0.75 + halo) + vec3(hot * 0.12);
  color = vec4(light * vColor.a, 0.0);
}
