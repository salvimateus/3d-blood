//#include common
// The metal block (a rounded box) and the porcelain discs, both built from the vertex number.
uniform int u_kind;
uniform mat4 u_model;
uniform vec3 u_half;
uniform vec4 u_disc;
out vec3 v_position;
out vec3 v_normal;
out vec3 v_local;
out vec3 v_brush;
out vec3 v_across;

const int GRID = 8;
const int AROUND = 64;

void main() {
  vec3 p;
  vec3 n;
  vec2 corner = vec2(0.0);
  int k = gl_VertexID % 6;
  corner = vec2(k == 1 || k == 2 || k == 4 ? 1.0 : 0.0, k == 2 || k == 4 || k == 5 ? 1.0 : 0.0);
  if (u_kind == 0) {
    int quad = gl_VertexID / 6;
    int face = quad / (GRID * GRID);
    int cell = quad % (GRID * GRID);
    vec2 uv = (vec2(cell % GRID, cell / GRID) + corner) / float(GRID) * 2.0 - 1.0;
    int axis = face / 2;
    float side = face % 2 == 0 ? 1.0 : -1.0;
    vec3 cube;
    cube[axis] = side;
    cube[(axis + 1) % 3] = uv.x * side;
    cube[(axis + 2) % 3] = uv.y;
    float radius = 0.07;
    // Spread the grid towards the edges, where the rounding is.
    vec3 q = sign(cube) * pow(abs(cube), vec3(0.55)) * u_half;
    vec3 inner = clamp(q, -(u_half - radius), u_half - radius);
    n = normalize(q - inner + 1e-5 * cube);
    p = inner + n * radius;
    p = (u_model * vec4(p, 1.0)).xyz;
    n = normalize(mat3(u_model) * (n / u_half) * u_half.x);
    n = normalize(mat3(normalize(u_model[0].xyz), normalize(u_model[1].xyz), normalize(u_model[2].xyz)) * normalize(q - inner + 1e-5 * cube));
    p = u_model[3].xyz + mat3(normalize(u_model[0].xyz), normalize(u_model[1].xyz), normalize(u_model[2].xyz)) * (inner + normalize(q - inner + 1e-5 * cube) * radius);
    v_local = inner + normalize(q - inner + 1e-5 * cube) * radius;
    // The brush runs along the x axis of the block, on the two faces across it along z.
    v_brush = normalize(axis == 0 ? u_model[2].xyz : u_model[0].xyz);
    v_across = normalize(cross(n, v_brush));
  } else {
    // A turned profile: rim, rounded edge and side, from the axis to the table.
    int quad = gl_VertexID / 6;
    int ring = quad / AROUND;
    float angle = (float(quad % AROUND) + corner.x) / float(AROUND) * 6.28318530718;
    float radius = u_disc.z;
    float height = u_disc.w;
    int row = ring + int(corner.y);
    vec2 profile[6] = vec2[](vec2(0.0, height), vec2(radius - 0.14, height), vec2(radius - 0.07, height + 0.03), vec2(radius, height), vec2(radius - 0.03, height - 0.07), vec2(radius * 0.7, 0.0));
    vec2 normals[6] = vec2[](vec2(0.0, 1.0), vec2(-0.3, 0.95), vec2(0.0, 1.0), vec2(0.9, 0.45), vec2(1.0, -0.2), vec2(1.0, -0.1));
    vec2 point = profile[row];
    vec2 normal = normalize(normals[row]);
    p = vec3(u_disc.x + cos(angle) * point.x, point.y, u_disc.y + sin(angle) * point.x);
    n = vec3(cos(angle) * normal.x, normal.y, sin(angle) * normal.x);
  }
  if (u_kind != 0) {
    v_local = p;
    v_brush = vec3(1.0, 0.0, 0.0);
    v_across = vec3(0.0, 0.0, 1.0);
  }
  v_position = p;
  v_normal = n;
  gl_Position = u_viewProj * vec4(p, 1.0);
}
