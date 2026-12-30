//#include common
layout(location = 0) in vec4 a_place;
layout(location = 1) in vec4 a_state;
out vec2 v_at;
flat out vec4 v_state;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  int kind = int(a_state.x + 0.5);
  float age = a_state.y;
  float size = a_place.w;
  mat4 vp = VIEW_PROJECTION;
  vec3 right = normalize(vec3(vp[0][0], vp[1][0], vp[2][0]));
  vec3 up = normalize(vec3(vp[0][1], vp[1][1], vp[2][1]));
  vec3 p = a_place.xyz;
  if (kind == 1) {
    // A ring lies flat and opens.
    float r = size * (0.35 + age * 1.1);
    p += vec3(corner.x, 0.0, corner.y) * r;
  } else {
    if (kind == 0) size *= 0.7 + age * 1.3;
    float c = cos(a_state.z);
    float s = sin(a_state.z);
    vec2 q = mat2(c, s, -s, c) * corner;
    if (kind == 3 || kind == 4) q.y *= 0.55;
    if (kind == 5) q = vec2(corner.x, corner.y * 0.03);
    p += (right * q.x + up * q.y) * size;
  }
  v_at = corner;
  v_state = a_state;
  gl_Position = a_place.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : VIEW_PROJECTION * vec4(p, 1.0);
}
