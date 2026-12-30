layout(location = 2) in vec4 i_place; // position, size
uniform vec4 u[30];
out vec2 v_corner;
out vec3 v_world;

// Particles between the camera and the heart get smaller, so that the anatomy stays in view.
float front_scale(vec3 place) {
  vec3 ray = place - u[8].xyz;
  float depth = dot(ray, u[25].xyz);
  float off = length(ray - u[25].xyz * depth) * u[20].z / max(depth, 0.1);
  float front = smoothstep(0.3, -0.9, depth - u[20].z) * smoothstep(1.9, 0.9, off);
  return mix(1.0, u[20].w, front);
}

void main() {
  v_corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  v_world = i_place.xyz + (u[23].xyz * v_corner.x + u[24].xyz * v_corner.y) * i_place.w * front_scale(i_place.xyz);
  gl_Position = mat4(u[0], u[1], u[2], u[3]) * vec4(v_world, 1.0);
}
