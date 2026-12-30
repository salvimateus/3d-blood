//#include common
// Signed distances of all faces of one jelly add up to the length of the view ray inside it.
uniform sampler2D u_scene;
in vec3 v_position;
in vec3 v_normal;
in vec3 v_rest;
out vec4 color;

void main() {
  float behind = texelFetch(u_scene, ivec2(gl_FragCoord.xy), 0).a;
  float d = min(viewDistance(v_position), behind);
  color = vec4(gl_FrontFacing ? -d : d, 0.0, 0.0, 0.0);
}
