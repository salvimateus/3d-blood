//#include common
uniform sampler2D u_scene;
uniform vec2 u_size;
in vec3 v_position;
in vec3 v_normal;
out vec4 color;

// Signed distances of all faces add up to the length of the view ray inside the body, up to what lies in it.
void main() {
  float behind = texture(u_scene, gl_FragCoord.xy / u_size).a;
  float d = min(length(v_position - u_eye), behind);
  color = vec4(gl_FrontFacing ? -d : d, 0.0, 0.0, 0.0);
}
