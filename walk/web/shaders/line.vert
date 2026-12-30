uniform mat4 uView;
uniform vec4 uSize;  // width, height, lens
layout(location = 0) in vec4 from;  // w width in metres
layout(location = 1) in vec4 to;
layout(location = 2) in vec4 tint;  // w strength
out vec2 vAt;      // pixels along and across the stroke
out float vLength;
out float vRadius;
out vec4 vColor;

void main() {
  vec4 a = uView * vec4(from.xyz, 1.0);
  vec4 b = uView * vec4(to.xyz, 1.0);
  if (a.w < 0.1 || b.w < 0.1) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 half_ = uSize.xy * 0.5;
  vec2 pa = a.xy / a.w * half_;
  vec2 pb = b.xy / b.w * half_;
  vec2 d = pb - pa;
  float len = length(d);
  vec2 along = len > 0.001 ? d / len : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);
  vRadius = max(from.w * uSize.z * half_.y / ((a.w + b.w) * 0.5), 1.6);
  float pad = vRadius * 3.0;
  int c = gl_VertexID;
  float u = (c == 1 || c == 2 || c == 4) ? 1.0 : 0.0;
  float v = (c == 2 || c == 4 || c == 5) ? 1.0 : -1.0;
  vec2 p = mix(pa - along * pad, pb + along * pad, u) + across * v * pad;
  vAt = vec2(mix(-pad, len + pad, u), v * pad);
  vLength = len;
  vColor = tint;
  gl_Position = vec4(p / half_, 0.0, 1.0);
}
