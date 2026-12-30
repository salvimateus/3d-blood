//#include common
//#include place

void main() {
  gl_Position = LIGHT * vec4(place(), 1.0);
}
