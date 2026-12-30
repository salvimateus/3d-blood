in vec3 world;
flat in vec4 ball;
flat in vec4 look;

void main() {
  vec3 d = world - ball.xyz;
  d -= SUN * dot(d, SUN);
  float h = ball.w * ball.w - dot(d, d);
  if (h <= 0.0) discard;
  vec4 clip = LIGHT * vec4(ball.xyz + d + SUN * sqrt(h), 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
}
