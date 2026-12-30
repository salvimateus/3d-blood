#version 300 es
// Adds each strand to the layers that lie behind it.
precision highp float;
uniform highp sampler2D u_front;
uniform float u_weight;
in float v_coverage;
out vec4 layers;

void main() {
  float d = (gl_FragCoord.z - texelFetch(u_front, ivec2(gl_FragCoord.xy), 0).r) * 1.2;
  layers = vec4(step(d, 0.004), step(d, 0.012), step(d, 0.030), 1.0) * v_coverage * u_weight;
}
