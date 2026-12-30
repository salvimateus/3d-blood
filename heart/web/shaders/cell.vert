layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 i_place; // position, size
layout(location = 3) in vec4 i_spin;  // axis, angle
uniform vec4 u[30];
out vec3 v_world;
out vec3 v_normal;
out vec3 v_local;
out float v_seed;

vec3 turn(vec3 p, vec3 a, float angle) {
  float s = sin(angle), c = cos(angle);
  return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c);
}

// Particles between the camera and the heart get smaller, so that the anatomy stays in view.
float front_scale(vec3 place) {
  vec3 ray = place - u[8].xyz;
  float depth = dot(ray, u[25].xyz);
  float off = length(ray - u[25].xyz * depth) * u[20].z / max(depth, 0.1);
  float front = smoothstep(0.3, -0.9, depth - u[20].z) * smoothstep(1.9, 0.9, off);
  return mix(1.0, u[20].w, front);
}

void main() {
  vec3 axis = normalize(i_spin.xyz);
  // A second rotation gives each cell its own resting tilt.
  vec3 tilt = normalize(axis.zxy * vec3(1.0, -1.0, 1.0) + 0.001);
  vec3 p = turn(turn(a_pos, tilt, i_place.w * 977.0), axis, i_spin.w);
  v_normal = turn(turn(a_normal, tilt, i_place.w * 977.0), axis, i_spin.w);
  v_local = a_pos;
  v_seed = fract(i_place.w * 613.0);
  v_world = i_place.xyz + p * i_place.w * front_scale(i_place.xyz);
  gl_Position = mat4(u[0], u[1], u[2], u[3]) * vec4(v_world, 1.0);
}
