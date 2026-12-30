//#include common
in vec2 v_uv;

out vec4 color;

void main() {
  float aspect = u[9].x;
  vec2 p = (v_uv - 0.5) * vec2(aspect, 1.0);
  float r = length(p);
  // Speed lines at the rim of the view.
  float angle = atan(p.y, p.x);
  float ray = floor(angle * 34.0);
  float seed = fract(sin(ray * 91.7) * 4375.5453);
  float dash = fract(r * 1.6 - u[9].y * (2.2 + seed * 1.8) + seed * 7.0);
  float line = step(0.72, seed) * smoothstep(0.35, 0.0, abs(fract(angle * 34.0) - 0.5)) * smoothstep(0.5, 0.0, abs(dash - 0.5));
  float alpha = line * u[12].x * smoothstep(0.30, 0.75, r / max(aspect, 1.0) * 1.4) * 0.55;
  vec3 c = vec3(1.0) * alpha;
  float flash = u[12].z * 0.07;
  c += vec3(1.0, 0.92, 0.75) * flash;
  alpha += flash;
  // The respawn closes and opens as an iris.
  float fade = u[12].y;
  float iris = fade <= 0.0 ? 0.0 : smoothstep(-0.02, 0.02, r - (1.0 - fade) * length(vec2(aspect, 1.0)) * 0.56);
  color = vec4(c * (1.0 - iris) + vec3(0.14, 0.06, 0.26) * iris, max(alpha, iris));
}
