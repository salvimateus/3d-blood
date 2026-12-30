layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in vec4 a_info; // material, occlusion, flex, breath
layout(location = 4) in vec4 a_bones;
layout(location = 5) in vec4 a_weights;

// Two vec4 per bone: the real and the dual part of a unit dual quaternion.
uniform vec4 u_bones[106];

// The rotation of the last skinned vertex.
vec4 g_turn;

vec3 turn(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void skinned(out vec3 position, out vec3 normal) {
  float flex = a_position.x > 0.0 ? u[9].x : u[9].w;
  vec3 p = a_position + faceMove(a_position) + a_normal * (a_info.z * 0.012 * flex + a_info.w * 0.0065 * u[9].y);
  int first = int(a_bones.x) * 2;
  vec4 pivot = u_bones[first];
  vec4 real = pivot * a_weights.x;
  vec4 dual = u_bones[first + 1] * a_weights.x;
  for (int i = 1; i < 4; i++) {
    int b = int(a_bones[i]) * 2;
    float w = a_weights[i] * (dot(pivot, u_bones[b]) < 0.0 ? -1.0 : 1.0);
    real += u_bones[b] * w;
    dual += u_bones[b + 1] * w;
  }
  float scale = 1.0 / length(real);
  real *= scale;
  dual *= scale;
  vec3 move = 2.0 * (real.w * dual.xyz - dual.w * real.xyz + cross(real.xyz, dual.xyz));
  g_turn = real;
  position = turn(real, p) + move;
  normal = turn(real, a_normal);
}
