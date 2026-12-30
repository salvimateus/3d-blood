//#include common
// Projects geometry along the light onto the floor plane.
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
out vec3 v_normal;
out float v_height;

void main() {
  v_normal = a_normal;
  v_height = a_position.y;
  gl_Position = vec4(groundPoint(a_position) / LIGHT_EXTENT, 0.0, 1.0);
}
