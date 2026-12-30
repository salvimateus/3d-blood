//#include common
//#include skin

void main() {
  vec3 position, normal;
  skinned(position, normal);
  gl_Position = LIGHT * vec4(position, 1.0);
}
