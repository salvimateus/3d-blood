//#include common
layout(location = 0) in vec3 a_sign;
layout(location = 2) in vec3 a_inset;
layout(location = 3) in vec4 a_box;
layout(location = 4) in vec4 a_half;

void main() {
  vec3 p = a_box.xyz + a_sign * a_half.xyz - a_sign * a_inset * 0.055;
  gl_Position = LIGHT_PROJECTION * vec4(p, 1.0);
}
