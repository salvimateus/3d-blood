in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vColor;
in vec4 vShadow;
flat in int vMaterial;
uniform vec3 uEye;
uniform vec3 uSun;
uniform highp sampler2DShadow uShadow;
out vec4 color;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float shadow() {
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float texel = 1.0 / float(textureSize(uShadow, 0).x);
  float sum = 0.0;
  // A rotated disc of samples gives a soft edge with no banding.
  float angle = hash(vec3(gl_FragCoord.xy, 1.0)) * 6.2831853;
  mat2 spin = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * 2.8;
    float a = float(i) * 2.399963;
    sum += texture(uShadow, vec3(p.xy + spin * vec2(cos(a), sin(a)) * r * texel, p.z - 0.0012));
  }
  return sum / 12.0;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 sky(vec3 d) {
  return mix(vec3(0.62, 0.47, 0.36), mix(vec3(1.05, 0.86, 0.68), vec3(0.46, 0.62, 0.85), clamp(d.y * 1.6, 0.0, 1.0)), smoothstep(-0.2, 0.15, d.y));
}

void main() {
  int material = vMaterial;
  if (material >= 16) {
    // A shape between the camera and the game keeps only one pixel in four.
    material -= 16;
    ivec2 pixel = ivec2(gl_FragCoord.xy) & 1;
    if (pixel.x + pixel.y * 2 != 0) discard;
  }
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vWorld);
  vec3 albedo = pow(vColor, vec3(2.2));
  float rough = 0.65, metal = 0.0, gloss = 0.04;
  vec3 q = vLocal;
  if (material == 0) {
    // Wood: rings stretched along the longest side.
    float grain = noise(vec3(q.x * 2.2, q.y * 14.0, q.z * 2.2) + noise(q * 3.0) * 2.5);
    albedo *= 0.86 + 0.28 * grain;
    albedo *= 0.95 + 0.1 * noise(q * 22.0);
    rough = 0.55;
  } else if (material == 1) {
    albedo *= 0.82 + 0.3 * noise(vWorld * 5.0) * 0.8 + 0.12 * noise(vWorld * 23.0);
    rough = 0.9;
  } else if (material == 2) {
    metal = 0.75; rough = 0.32;
    albedo *= 0.92 + 0.16 * noise(q * 9.0);
  } else if (material == 3) {
    rough = 0.85;
  } else if (material == 4) {
    rough = 0.3; gloss = 0.06;
    albedo *= 0.96 + 0.08 * noise(q * 6.0);
  } else if (material == 5) {
    albedo *= 0.8 + 0.3 * noise(vWorld * 2.1) + 0.16 * noise(vWorld * 17.0);
    rough = 0.95;
  } else if (material == 6) {
    metal = 0.55; rough = 0.28;
    albedo *= 1.15;
  } else {
    metal = 0.4; rough = 0.08; gloss = 0.2;
    if (n.y > 0.9) n = normalize(n + 0.06 * vec3(noise(vWorld * 3.0) - 0.5, 0.0, noise(vWorld * 3.0 + 7.0) - 0.5));
  }
  float lit = shadow() * max(dot(n, uSun), 0.0);
  vec3 sun = vec3(3.25, 2.4, 1.6) * lit;
  vec3 ambient = mix(vec3(0.34, 0.24, 0.17), vec3(0.48, 0.58, 0.78), n.y * 0.5 + 0.5) * 0.85;
  // Corners near the floor get less of the sky.
  ambient *= mix(0.62, 1.0, smoothstep(0.0, 0.8, vWorld.y));
  vec3 fill = vec3(0.28, 0.33, 0.45) * max(dot(n, normalize(vec3(0.7, 0.2, 0.3))), 0.0);
  vec3 h = normalize(uSun + v);
  float power = 2.0 / (rough * rough * rough + 0.01);
  float spec = pow(max(dot(n, h), 0.0), power) * (power + 8.0) / 40.0;
  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 f0 = mix(vec3(gloss), albedo, metal);
  vec3 result = albedo * (1.0 - metal) * (sun + ambient + fill);
  result += f0 * spec * sun;
  result += sky(reflect(-v, n)) * (f0 * metal + fresnel * (1.0 - rough) * 0.5) * mix(0.6, 1.0, smoothstep(0.0, 0.8, vWorld.y));
  float fog = smoothstep(42.0, 90.0, length(uEye - vWorld));
  result = mix(result, pow(sky(-v), vec3(2.2)), fog);
  color = vec4(pow(aces(result * 0.72), vec3(1.0 / 2.2)), 1.0);
}
