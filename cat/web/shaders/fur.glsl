// Vertex data moved by Blood: position and fur length, normal and occlusion, hair direction.
uniform highp sampler2D u_dynamic;
// Coat coordinates and part, rest normal and tube parameter.
uniform highp sampler2D u_static;

struct Vertex {
  vec3 p;
  float len;
  vec3 n;
  float ao;
  vec3 comb;
  vec4 look;
  vec4 rest;
};

Vertex fetch(int i) {
  ivec2 d = ivec2((i % 512) * 3, i / 512);
  ivec2 s = ivec2((i % 512) * 2, i / 512);
  vec4 a = texelFetch(u_dynamic, d, 0);
  vec4 b = texelFetch(u_dynamic, d + ivec2(1, 0), 0);
  vec4 c = texelFetch(u_dynamic, d + ivec2(2, 0), 0);
  return Vertex(a.xyz, a.w, b.xyz, b.w, c.xyz, texelFetch(u_static, s, 0), texelFetch(u_static, s + ivec2(1, 0), 0));
}

// How much the stroking hand presses this spot.
float pressed(vec3 p) {
  // Measured from the line of sight, so that the dent sits right under the cursor.
  vec3 sight = normalize(u[11].xyz - EYE);
  float off = length(cross(p - EYE, sight));
  return u[11].w * smoothstep(0.27, 0.03, off) * smoothstep(0.75, 0.30, distance(p, u[11].xyz));
}

// Where a hair of this vertex is at height h (0 root, 1 tip): combed, heavy, and bent by the hand.
vec3 fur_point(Vertex v, float h) {
  float f = pressed(v.p);
  vec3 sight = normalize(u[11].xyz - EYE);
  vec3 away = v.p - EYE;
  away -= sight * dot(away, sight);
  away -= v.n * dot(away, v.n);
  away = away / (length(away) + 0.05);
  vec3 drag = vec3(u[12].xy, 0.0);
  float len = v.len * (1.0 - 0.50 * f);
  vec3 breeze = vec3(sin(TIME * 1.6 + v.p.y * 7.0), 0.0, cos(TIME * 1.3 + v.p.x * 6.0)) * 0.035;
  vec3 offset = v.n * h * (0.92 - 0.66 * f)
    + v.comb * h * (0.25 + 0.55 * h)
    + vec3(0.0, -0.24, 0.0) * h * h
    + (u[13].xyz + breeze) * h * h
    + (away * 1.25 + drag * 1.1) * h * f;
  return v.p - v.n * f * 0.030 + offset * len;
}
