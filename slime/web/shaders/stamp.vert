layout(location = 0) in vec3 a_stamp;
layout(location = 1) in vec4 a_color;
out vec4 v_color;
void main() {
  v_color = a_color;
  gl_Position = vec4(a_stamp.xy / 1024.0 - 1.0, 0.0, 1.0);
  gl_PointSize = a_stamp.z * 2.3;
}
