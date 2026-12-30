in vec2 vAt;
in vec4 vTint;
out vec4 color;

void main() {
  // An alpha above one marks a chip of debris; below it, a puff of dust.
  if (vTint.a > 1.0) {
    if (abs(vAt.x) + abs(vAt.y) > 1.2) discard;
    color = vec4(vTint.rgb * (0.75 + 0.25 * vAt.y), min((vTint.a - 1.0) * 3.0, 1.0));
    return;
  }
  float soft = max(1.0 - dot(vAt, vAt), 0.0);
  color = vec4(vTint.rgb, vTint.a * soft * soft);
}
