//#include common
uniform sampler2D u_scene;
uniform sampler2D u_thickness;
uniform vec2 u_size;
in vec3 v_position;
in vec3 v_normal;
in vec3 v_tone;
out vec4 color;

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  // A wet film: only a faint ripple that travels with the material.
  vec3 q = v_tone * 6.0 + vec3(0.0, u_time * 0.2, 0.0);
  float here = noise3(q);
  vec3 bump = vec3(noise3(q + vec3(0.3, 0, 0)) - here, noise3(q + vec3(0, 0.3, 0)) - here, noise3(q + vec3(0, 0, 0.3)) - here);
  n = normalize(n - (bump - n * dot(bump, n)) * 0.22);
  if (dot(n, view) < 0.0) n = normalize(n - 1.7 * dot(n, view) * view);

  vec2 uv = gl_FragCoord.xy / u_size;
  float thickness = clamp(texture(u_thickness, uv).r, 0.008, 3.0);
  float deep = 1.0 - exp(-thickness * 1.7);

  // What lies behind, bent and blurred by the body.
  vec3 bent = refract(-view, n, 1.0 / 1.33);
  vec3 exit = v_position + bent * min(thickness, 0.9) * 0.7;
  vec4 clip = u_viewProj * vec4(exit, 1.0);
  vec2 target = clamp(clip.xy / clip.w * 0.5 + 0.5, vec2(0.001), vec2(0.999));
  float blur = (2.0 + 30.0 * deep) / u_size.y;
  float dist = length(v_position - u_eye);
  vec3 behind = vec3(0.0);
  float spin = hash3(vec3(gl_FragCoord.xy, 1.0)) * 6.283;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996 + spin;
    float r = sqrt((float(i) + 0.5) / 12.0) * blur;
    vec4 s = texture(u_scene, target + vec2(cos(a) * u_size.y / u_size.x, sin(a)) * r);
    behind += s.a < dist ? texture(u_scene, uv).rgb : s.rgb;
  }
  behind /= 12.0;

  // Colour comes from the path through the body: pale where thin, deep olive where thick.
  float soft = noise3(v_tone * 1.7 + 3.0);
  vec3 tint = mix(vec3(0.50, 0.66, 0.22), vec3(0.36, 0.52, 0.16), soft);
  vec3 absorb = vec3(1.7, 0.8, 2.6) * (0.85 + 0.3 * soft);
  vec3 through = behind * exp(-absorb * (0.12 + thickness * 1.5));
  vec3 light = lighting(v_position, n, 1.0);
  float grey = dot(light, vec3(0.3, 0.55, 0.15));
  light = mix(light, vec3(grey), 0.6);
  vec3 scatter = mix(tint * 0.5, vec3(0.075, 0.17, 0.045), smoothstep(0.15, 1.6, thickness));
  float milk = 0.34 + 0.45 * deep;
  vec3 result = mix(through, scatter * (light * 1.15 + 0.16), milk);

  // Inside: bubbles and dirt at three depths, and thin veins near the core.
  float inner = smoothstep(0.03, 0.2, thickness);
  for (int i = 1; i <= 3; i++) {
    float d = float(i) * 0.13;
    vec3 at = v_tone - view * min(d, thickness) * 0.9;
    float fade = (1.0 - float(i) * 0.22) * inner;
    vec3 cell = at * (4.5 + float(i) * 1.5) + float(i) * 11.0;
    float pick = hash3(floor(cell));
    if (pick > 0.8) {
      vec3 f = fract(cell) - 0.5;
      float size = 0.08 + (pick - 0.8) * 1.1;
      float r = length(f);
      result += vec3(0.55, 0.68, 0.45) * (light * 0.35 + 0.05) * smoothstep(0.05, 0.0, abs(r - size)) * fade * 0.8;
      result += vec3(0.8, 0.9, 0.8) * smoothstep(size * 0.45, 0.0, length(f - vec3(-0.4, 0.5, 0.1) * size)) * fade * 0.18;
    }
    float grit = smoothstep(0.74, 0.86, noise3(at * 26.0 + float(i) * 5.0)) * smoothstep(0.5, 0.75, noise3(at * 4.0 + float(i)));
    result *= 1.0 - grit * fade * 0.45;
  }
  vec3 core = v_tone - view * min(0.3, thickness) * 0.8;
  vec3 warp = vec3(noise3(core * 2.4), noise3(core * 2.4 + 7.0), noise3(core * 2.4 + 13.0)) - 0.5;
  float vein = 1.0 - smoothstep(0.0, 0.045, abs(noise3(core * 3.2 + warp * 2.6) - 0.5));
  float near_core = smoothstep(0.85, 0.3, length(core)) * smoothstep(0.2, 0.7, thickness);
  result = mix(result, vec3(0.035, 0.014, 0.014), vein * near_core * 0.85);
  result *= 1.0 - 0.35 * near_core * smoothstep(0.55, 0.2, length(core) + noise3(core * 3.0) * 0.25);
  // Light that crosses thin parts.
  result += tint * tint * exp(-thickness * 6.0) * 0.08;

  // The film: a colourless reflection and small sharp highlights.
  float facing = max(dot(n, view), 0.0);
  float fresnel = 0.02 + 0.4 * pow(1.0 - facing, 5.0);
  vec3 sky = environment(reflect(-view, n));
  result = mix(result, vec3(dot(sky, vec3(0.3, 0.5, 0.2))) * vec3(0.85, 0.95, 1.05), fresnel);
  result += vec3(0.75, 0.85, 1.0) * pow(max(dot(n, normalize(view + MOON)), 0.0), 700.0) * 5.0;
  for (int i = 0; i < 3; i++) {
    vec3 to = normalize(lampPosition(i) - v_position);
    result += vec3(0.92, 0.95, 1.0) * pow(max(dot(n, normalize(view + to)), 0.0), 500.0) * 2.2;
  }
  color = vec4(result, dist);
}
