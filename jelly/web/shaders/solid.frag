//#include common
//#include table
uniform int u_kind;
in vec3 v_position;
in vec3 v_normal;
in vec3 v_local;
in vec3 v_brush;
in vec3 v_across;
out vec4 color;

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  vec3 bounce = reflect(-view, n);
  vec3 result;
  if (u_kind == 0) {
    // Fine grooves: thin across the brush, long along it.
    float along = dot(v_local, mat3(v_brush, v_across, n) * vec3(1.0, 0.0, 0.0));
    float across = v_local.y + v_local.z * 0.93 + v_local.x * 0.11;
    float fine = grain(vec2(across * 260.0, along * 3.0));
    float broad = grain(vec2(across * 70.0, along * 1.5));
    float fresnel = pow(1.0 - max(dot(n, view), 0.0), 5.0);
    vec3 silver = vec3(0.8, 0.83, 0.87);
    // The grooves smear the reflection across the brush.
    vec3 reflection = vec3(0.0);
    for (int i = -4; i <= 4; i++) {
      vec3 r = normalize(bounce + v_across * (float(i) * 0.085 + (fine - 0.5) * 0.12));
      // A dark room with a floor glow, a bright horizon strip and narrow softboxes: high contrast reads as metal.
      // The strips follow the face, so that each side shows light and dark bands.
      float horizon = smoothstep(0.1, 0.02, abs(r.y - 0.12)) + smoothstep(0.07, 0.02, abs(r.y + 0.42));
      float sky = smoothstep(0.45, 0.95, r.y);
      float band = pow(0.5 + 0.5 * sin(atan(r.x, r.z) * 4.0 + r.y * 3.0), 14.0);
      reflection += mix(vec3(0.1, 0.06, 0.045), vec3(0.015, 0.022, 0.045), smoothstep(-0.3, 0.2, r.y))
        + horizon * vec3(1.0, 1.02, 1.05) + sky * vec3(0.5, 0.56, 0.68) + band * vec3(1.1, 1.05, 0.95);
    }
    reflection /= 9.0;
    // The bright end of each face falls off along the brush, as on a real brushed part.
    float sweep = 0.75 + 0.5 * sin(along * 6.0 + across * 1.5);
    result = reflection * mix(silver, vec3(1.0), fresnel) * (0.55 + 0.6 * fine + 0.3 * broad) * sweep + silver * 0.025;
    vec3 half_ = normalize(view + LIGHT);
    float a = dot(half_, v_brush) / 0.12;
    float b = dot(half_, v_across) / 0.28;
    result += vec3(0.6, 0.58, 0.55) * exp(-(a * a + b * b)) * (0.3 + 1.2 * fine) * max(dot(n, LIGHT), 0.0);
  } else {
    result = shadeGround(v_position, vec3(0.82, 0.82, 0.84), n);
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    result += environment(bounce) * fresnel * 0.5;
  }
  color = vec4(result, viewDistance(v_position));
}
