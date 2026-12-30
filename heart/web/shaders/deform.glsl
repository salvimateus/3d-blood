// Shared by the color and shadow passes: the beat applied to a resting vertex.
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 a_look;    // fat, coronary artery, coronary vein, occlusion
layout(location = 3) in vec4 a_vessel;  // aorta, pulmonary, vein, lumen
layout(location = 4) in vec4 a_motion;  // ventricles, right atrium, left atrium, great vessel
layout(location = 5) in vec2 a_extra;   // thickness, pulse delay

uniform vec4 u[30];

void deform(out vec3 p, out vec3 n) {
  p = a_pos;
  n = a_normal;
  float atrial = u[9].x, vent = u[9].y;
  float wave = mix(u[9].z, u[9].w, a_extra.y);

  // Great vessels swell as the pressure wave passes. The weight ramps in over a wide band, to
  // leave no crease at their roots; the far and thin ends swell less. The inner side of an open
  // mouth moves with the outer side, so that the wall never crosses itself.
  float strong = u[28].w; // 0 keeps the gentle beat of reduced motion
  float great = smoothstep(0.25, 1.0, a_motion.w) * (1.0 - 0.7 * a_vessel.z) * mix(1.0, 0.5, a_extra.y) * (1.0 - 2.0 * a_vessel.w);
  float gentle = a_motion.w * (a_vessel.x + a_vessel.y + a_vessel.z * 0.3);
  p += n * wave * (u[20].x * mix(gentle, great, strong) + 0.007 * a_look.y);

  // Atria squeeze toward their centers, then fill while the ventricles contract.
  p -= (p - u[28].xyz) * (u[19].w * atrial - 0.04 * vent) * a_motion.y;
  p -= (p - u[29].xyz) * (u[19].w * atrial - 0.03 * vent) * a_motion.z;

  // Ventricles: narrow, shorten toward the apex and twist.
  vec3 apex = u[26].xyz;
  vec3 axis = u[27].xyz - apex;
  float len = length(axis);
  axis /= len;
  float h = dot(p - apex, axis);
  vec3 radial = p - apex - axis * h;
  float k = clamp(h / len, 0.0, 1.0);
  float w = a_motion.x;
  radial *= 1.0 - u[19].x * vent * w * (0.45 + 0.55 * sin(3.14159 * min(k * 0.85 + 0.1, 1.0)));
  // The base comes down, carrying the atria and vessels, and the apex comes up.
  float drop = u[19].y * vent * len * mix(mix(0.4, 0.5, strong), k, w) - u[26].w * vent * w * (1.0 - k) * (1.0 - k);
  float angle = u[19].z * vent * w * (1.0 - k) * (1.0 - k * 0.3);
  float s = sin(angle), c = cos(angle);
  radial = radial * c + cross(axis, radial) * s + axis * dot(axis, radial) * (1.0 - c);
  n = normalize(n * c + cross(axis, n) * s + axis * dot(axis, n) * (1.0 - c));
  p = apex + axis * (h - drop) + radial;
}
