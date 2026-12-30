//#include common
uniform sampler2D u_scene;
uniform sampler2D u_thickness;
uniform vec3 u_tint;
uniform float u_shape;
uniform vec4 u_impacts[8];
in vec3 v_position;
in vec3 v_normal;
in vec3 v_rest;
out vec4 color;

float cellNoise(vec3 p) {
  vec3 i = floor(p);
  p = fract(i * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  if (dot(n, view) < 0.0) n = normalize(n - 2.0 * dot(n, view) * view);
  vec2 size = vec2(textureSize(u_scene, 0));
  vec2 uv = gl_FragCoord.xy / size;
  float thickness = clamp(texture(u_thickness, uv).r, 0.02, 3.0);

  // Screen space refraction: bend the ray and look up what lies behind.
  vec3 bent = refract(-view, n, 1.0 / JELLY_IOR);
  vec3 exit = v_position + bent * thickness * 0.85;
  vec4 clip = u_viewProj * vec4(exit, 1.0);
  vec2 target = clamp(clip.xy / clip.w * 0.5 + 0.5, vec2(0.001), vec2(0.999));
  vec4 behind = texture(u_scene, target);
  // Do not pull in things that stand in front of the jelly.
  if (behind.a < viewDistance(v_position)) behind = texture(u_scene, uv);

  vec3 tint = u_tint;
  float density = 1.0;
  if (u_shape < 0.5) {
    float caramel = smoothstep(0.74, 0.8, v_rest.y + 0.015 * sin(v_rest.x * 17.0) * sin(v_rest.z * 13.0));
    tint = mix(tint, vec3(0.55, 0.2, 0.03), caramel);
    density = mix(1.25, 2.6, caramel);
  }
  vec3 absorb = (1.0 - tint) * JELLY_ABSORB * density + 0.08;
  vec3 through = exp(-absorb * thickness);
  vec3 inside = behind.rgb * through;

  // Light scattered inside: a glow that grows with thickness, brighter against the light.
  float backlit = pow(max(dot(-view, LIGHT * vec3(-1.0, 0.25, -1.0)) * 0.5 + 0.5, 0.0), 2.0);
  float wrap = max(dot(n, LIGHT) * 0.5 + 0.5, 0.0);
  inside += tint * tint * (1.0 - exp(-1.7 * thickness)) * (0.08 + 0.24 * wrap * wrap + 0.18 * backlit);
  // Light that crosses the body and leaves on the far side of the light.
  inside += tint * tint * pow(1.0 - max(dot(n, LIGHT), 0.0), 2.0) * pow(max(dot(n, view), 0.0), 2.0) * 0.12;

  // Small air bubbles fixed in the rest shape.
  vec3 q = v_rest * 13.0 + bent * 1.5;
  float bubble = step(0.93, cellNoise(q)) * smoothstep(0.24, 0.12, length(fract(q) - 0.5));
  inside += bubble * 0.12 * (0.3 + tint);

  float facing = max(dot(n, view), 0.0);
  float fresnel = 0.02 + JELLY_FRESNEL * pow(1.0 - facing, 5.0);
  vec3 bounce = reflect(-view, n);
  vec3 result = mix(inside, environment(bounce), fresnel);
  // The face and the belly line of the bear: denser jelly, fixed in the rest shape.
  if (u_shape > 1.5 && u_shape < 2.5) {
    vec3 mirrored = vec3(abs(v_rest.x), v_rest.y, v_rest.z);
    float eye = smoothstep(0.062, 0.048, distance(mirrored, vec3(0.115, 1.145, 0.315)));
    float nose = smoothstep(1.15, 0.85, length((v_rest - vec3(0.0, 1.035, 0.395)) / vec3(0.062, 0.045, 0.05)));
    float ring = abs(length((v_rest.xy - vec2(0.0, 0.56)) / vec2(0.175, 0.17)) - 1.0) * 0.17;
    float belly = smoothstep(0.03, 0.012, ring) * step(0.12, v_rest.z);
    result = mix(result, vec3(0.3, 0.0, 0.01), belly * 0.7);
    result = mix(result, vec3(0.018, 0.004, 0.006) + environment(bounce) * fresnel, max(eye, nose));
  }

  // Wet highlights.
  vec3 half_ = normalize(view + LIGHT);
  result += vec3(1.0, 0.97, 0.92) * (pow(max(dot(n, half_), 0.0), JELLY_SHARPNESS) * 7.0 + pow(max(dot(n, half_), 0.0), 60.0) * 0.14);
  result += environment(bounce) * 0.05 * smoothstep(0.5, 1.0, bounce.y);

  for (int i = 0; i < 8; i++) {
    float age = u_impacts[i].w;
    if (age <= 0.0) continue;
    float d = distance(v_position, u_impacts[i].xyz);
    result += (0.4 + tint) * age * age * smoothstep(0.09, 0.0, abs(d - (1.0 - age) * 0.6)) * 0.7;
  }
  color = vec4(result, viewDistance(v_position));
}
