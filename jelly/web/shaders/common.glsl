uniform mat4 u_viewProj;
uniform vec3 u_eye;
uniform vec3 u_forward;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec2 u_tan;
uniform float u_time;

//#include tune


// Distance along the view, stored in the alpha of the scene.
float viewDistance(vec3 p) { return length(p - u_eye); }

vec2 groundPoint(vec3 p) { return p.xz - LIGHT.xz * (p.y / LIGHT.y); }

float softbox(vec3 d, vec3 axis, vec3 side, vec2 size) {
  float along = dot(d, axis);
  if (along <= 0.0) return 0.0;
  vec3 s = normalize(cross(axis, side));
  vec3 t = cross(s, axis);
  vec2 q = vec2(dot(d, s), dot(d, t)) / along;
  vec2 e = smoothstep(size + 0.04, size - 0.04, abs(q));
  return e.x * e.y;
}

// The room that surrounds the table: a warm wall, a window and two soft lamps.
vec3 environment(vec3 d) {
  float h = d.y;
  vec3 floorTone = vec3(0.55, 0.36, 0.26);
  vec3 wall = mix(vec3(0.72, 0.45, 0.38), vec3(0.6, 0.68, 0.86), smoothstep(0.0, 0.7, h));
  vec3 color = mix(floorTone, wall, smoothstep(-0.25, 0.08, h));
  float window = softbox(d, LIGHT, vec3(0.0, 1.0, 0.0), vec2(0.2, 0.14));
  vec2 bars = smoothstep(0.006, 0.016, abs(vec2(d.x + 0.45 * d.y, d.z - 0.44 * d.y)));
  color += vec3(7.0, 6.5, 5.7) * window * (0.55 + 0.45 * bars.x * bars.y);
  color += vec3(2.2, 2.6, 3.4) * softbox(d, normalize(vec3(0.85, 0.35, -0.25)), vec3(0.0, 1.0, 0.0), vec2(0.05, 0.3));
  color += vec3(2.6, 1.7, 1.2) * softbox(d, normalize(vec3(-0.2, 0.3, -0.93)), vec3(0.0, 1.0, 0.0), vec2(0.35, 0.05));
  return color;
}
