// u[0..3] view projection, u[4..7] light projection, u[8] eye and time, u[9] left flex, breath, aspect, right flex,
// u[10] key and effort, u[11] rim and exercise, u[12] gaze yaw, gaze pitch, sweat.
uniform vec4 u[17];

#define HEAD_LIGHT mat4(u[13], u[14], u[15], u[16])

/// How far the effort pulls a point of the face: brows down and lower lip open.
vec3 faceMove(vec3 rest) {
  float effort = u[10].w;
  float x = abs(rest.x);
  float front = smoothstep(0.035, 0.070, rest.z);
  float brow = front * smoothstep(1.7065, 1.7130, rest.y) * (1.0 - smoothstep(1.722, 1.742, rest.y)) * (1.0 - smoothstep(0.045, 0.062, x));
  float jaw = front * step(1.575, rest.y) * (1.0 - smoothstep(1.6295, 1.6320, rest.y)) * (1.0 - smoothstep(0.020, 0.045, x));
  vec3 move = vec3(-sign(rest.x) * 0.0012 * (1.0 - smoothstep(0.008, 0.035, x)), -0.0034, 0.0) * brow;
  move += vec3(0.0, -0.0042, -0.0008) * jaw;
  return move * effort;
}

#define VIEW mat4(u[0], u[1], u[2], u[3])
#define LIGHT mat4(u[4], u[5], u[6], u[7])
#define EYE u[8].xyz
#define KEY u[10].xyz
#define RIM u[11].xyz

const vec3 BACK_TOP = vec3(0.155, 0.185, 0.215);
const vec3 BACK_LOW = vec3(0.56, 0.54, 0.52);

vec3 backdrop(vec3 d) {
  float h = smoothstep(-0.12, 0.55, d.y);
  return mix(BACK_LOW, BACK_TOP, h);
}

vec3 tone(vec3 c) {
  c = max(c * 1.02, 0.0);
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return pow(c, vec3(1.0 / 2.2));
}
