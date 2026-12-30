//#include common
//#include table
in vec2 v_ndc;
out vec4 color;

void main() {
  vec3 dir = normalize(u_forward + u_right * v_ndc.x * u_tan.x + u_up * v_ndc.y * u_tan.y);
  float far = 60.0;
  vec3 room = environment(normalize(vec3(dir.x, abs(dir.y) * 0.5 + 0.05, dir.z)));
  // Out of focus lamps behind the table.
  vec2 cell = vec2(atan(dir.x, -dir.z) * 9.0, dir.y * 9.0);
  vec2 id = floor(cell);
  vec2 f = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 7.0)) - 0.5) * 0.5;
  room = mix(room, vec3(1.0, 0.82, 0.6) * 1.5, step(0.82, hash(id + 3.0)) * smoothstep(0.34, 0.24, length(f)) * 0.35);
  if (dir.y < 0.0) {
    float t = -u_eye.y / dir.y;
    vec3 p = u_eye + dir * t;
    float fade = smoothstep(9.0, 6.0, length(p.xz));
    if (fade > 0.0) {
      vec3 ground = shadeGround(p, tableColor(p.xz), vec3(0.0, 1.0, 0.0));
      color = vec4(mix(room, ground, fade), t);
      return;
    }
  }
  color = vec4(room, far);
}
