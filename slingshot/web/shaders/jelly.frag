//#include common
uniform sampler2D uScene;
uniform sampler2D uThickness;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vTint;
out vec4 color;

void main() {
  vec3 n = normalize(vNormal);
  vec3 view = normalize(uEye.xyz - vWorld);
  if (dot(n, view) < 0.0) n = normalize(n - 2.0 * dot(n, view) * view);
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uScene, 0));
  float thickness = clamp(texture(uThickness, uv).r, 0.1, 3.5);

  // Screen space refraction: bend the ray and look up what lies behind.
  vec3 bent = refract(-view, n, 1.0 / 1.35);
  vec4 clip = uView * vec4(vWorld + bent * thickness * 0.8, 1.0);
  vec2 target = clamp(clip.xy / clip.w * 0.5 + 0.5, vec2(0.001), vec2(0.999));
  vec4 behind = texture(uScene, target);
  float here = length(vWorld - uEye.xyz);
  if (behind.a < here) behind = texture(uScene, uv);

  vec3 tint = vTint * vTint;
  vec3 through = exp(-((1.0 - tint) * 1.25 + 0.08) * thickness);
  vec3 inside = behind.rgb * through;
  float shade = shadowAt(vWorld, n);
  float wrap = max(dot(n, LIGHT) * 0.5 + 0.5, 0.0);
  float backlit = pow(max(dot(-view, -LIGHT) * 0.5 + 0.5, 0.0), 2.0);
  inside += tint * (1.0 - exp(-1.5 * thickness)) * (0.16 + 0.75 * wrap * wrap * (0.35 + 0.65 * shade) + 0.2 * backlit);
  // Small air bubbles.
  vec3 q = vWorld * 6.0 + bent * 1.5;
  float bubble = step(0.94, hash(floor(q))) * smoothstep(0.24, 0.12, length(fract(q) - 0.5));
  inside += bubble * 0.12 * (0.3 + tint);

  float fresnel = 0.03 + 0.8 * pow(1.0 - max(dot(n, view), 0.0), 4.0);
  vec3 result = mix(inside, environment(reflect(-view, n)), fresnel);
  vec3 half_ = normalize(view + LIGHT);
  float spot = max(dot(n, half_), 0.0);
  result += vec3(1.0, 0.95, 0.88) * (pow(spot, 220.0) * 5.0 + pow(spot, 40.0) * 0.18) * shade;
  color = vec4(result, here);
}
