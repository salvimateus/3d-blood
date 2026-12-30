//#include common
in vec2 v_corner;
in vec2 v_look;
out vec4 color;

void main() {
  vec2 p = v_corner * 1.15;
  float d;
  vec3 tint;
  if (v_look.y < 1.5) {
    vec2 q = vec2(abs(p.x), p.y + 0.25);
    float upper = length(q - vec2(0.36, 0.44)) - 0.46;
    float lower = max(dot(q - vec2(0.0, -0.55), normalize(vec2(1.0, -0.84))), q.y - 0.46);
    d = min(upper, lower);
    tint = mix(vec3(0.95, 0.40, 0.52), vec3(1.0, 0.72, 0.76), smoothstep(-0.2, 0.8, p.y - p.x * 0.4));
  } else {
    d = min(min(segment(p, vec2(-0.55, 0.6), vec2(0.55, 0.6)), segment(p, vec2(0.55, 0.6), vec2(-0.55, -0.6))), segment(p, vec2(-0.55, -0.6), vec2(0.55, -0.6))) - 0.16;
    tint = vec3(1.0, 0.96, 0.92);
  }
  float aa = fwidth(d);
  color = vec4(tint, smoothstep(aa, -aa, d) * v_look.x);
}
