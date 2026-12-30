//#include common
//#include light

in vec3 v_world;
in vec3 v_local;
in vec3 v_normal;
in vec3 v_color;
in vec4 v_look;
in vec4 v_shadow;
out vec4 fragment;

const vec3 WARM = vec3(1.12, 1.02, 0.88);
const vec3 VIOLET = vec3(0.50, 0.38, 0.78);

float hash(vec3 p) {
  p = fract(p * 0.3183 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

// The painted studio that metals and gems reflect: warm sky, violet floor, two soft lamps.
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(0.30, 0.20, 0.42), vec3(0.93, 0.74, 0.60), smoothstep(-0.55, 0.05, d.y));
  c = mix(c, vec3(0.55, 0.80, 1.0), smoothstep(0.05, 0.75, d.y));
  c += vec3(1.0, 0.95, 0.82) * smoothstep(0.82, 0.99, dot(d, u[13].xyz));
  c += vec3(0.55, 0.65, 1.0) * smoothstep(0.80, 0.99, dot(d, u[14].xyz)) * 0.7;
  return c;
}

void main() {
  int material = int(v_look.x + 0.5);
  float ao = v_look.y;
  float edge = v_look.z;
  float extra = v_look.w;
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u[12].xyz - v_world);
  if (dot(n, view) < -0.25) n = -n;
  vec3 key = u[13].xyz;
  float facing = dot(n, key);
  float lit = smoothstep(-0.45, 0.85, facing);
  float shade = mix(0.28, 1.0, shadow(v_shadow));
  lit *= shade;
  float fresnel = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
  vec3 half_way = normalize(key + view);
  float spec = max(dot(n, half_way), 0.0);
  vec3 reflected = reflect(-view, n);

  // Hand painted variation: broad, soft patches of value.
  float brush = noise(v_local * 5.0 + float(material) * 7.0) * 0.65 + noise(v_local * 13.0) * 0.35 - 0.5;

  vec3 albedo = v_color;
  float metal = 0.0;
  if (material == 0) {
    // From deep blue at the guard to nearly white at the point.
    float up = smoothstep(0.45, 2.45, v_local.y);
    albedo = mix(vec3(0.80, 0.93, 0.99), v_color * vec3(0.78, 0.86, 0.95), smoothstep(0.0, 0.5, up));
    albedo = mix(albedo, vec3(0.18, 0.24, 0.42), smoothstep(0.45, 1.0, up));
    if (extra > 1.5) albedo = mix(albedo, vec3(0.90, 0.97, 1.0), 0.5);
    else if (extra > 0.5) albedo *= vec3(0.66, 0.70, 0.83);
    else albedo *= 1.08;
    metal = 0.16;
  } else if (material == 1) {
    albedo = mix(vec3(0.93, 0.42, 0.04), albedo, smoothstep(-0.7, 0.25, n.y));
    albedo = mix(albedo, vec3(1.0, 0.86, 0.30), smoothstep(0.35, 0.95, n.y));
    metal = 0.36;
  } else if (material == 4) {
    albedo = mix(albedo, vec3(0.66, 0.60, 0.62), smoothstep(0.4, 0.7, noise(v_local * 2.1 + 4.0)));
    albedo = mix(albedo, vec3(0.80, 0.76, 0.72), smoothstep(0.5, 0.95, n.y) * 0.7);
    // Moss that creeps over the upper faces.
    float moss = smoothstep(0.52, 0.68, noise(v_local * 3.2) * 0.75 + noise(v_local * 9.0) * 0.25) * smoothstep(0.55, 0.9, n.y);
    albedo = mix(albedo, vec3(0.45, 0.66, 0.20), moss);
  } else if (material == 5) {
    albedo = mix(vec3(0.10, 0.38, 0.20), albedo, smoothstep(0.0, 0.5, extra));
    albedo = mix(albedo, vec3(0.80, 0.93, 0.26), smoothstep(0.55, 1.0, extra));
  }
  albedo *= 1.0 + brush * (material == 4 ? 0.22 : material == 0 ? 0.07 : 0.13);

  // Warm light, violet shade, and painted occlusion that leans to violet too.
  vec3 c = albedo * mix(VIOLET * 0.92, WARM, lit);
  c *= mix(VIOLET * 0.8, vec3(1.0), ao);
  c += albedo * vec3(0.30, 0.36, 0.72) * max(dot(n, u[14].xyz), 0.0) * 0.28 * ao;

  if (metal > 0.0) {
    vec3 env = studio(reflected);
    vec3 tint = material == 1 ? vec3(1.0, 0.74, 0.22) : vec3(0.85, 0.92, 1.0);
    c = mix(c, env * tint * mix(0.55, 1.0, ao), metal * (0.55 + 0.45 * fresnel));
    vec3 shine = material == 1 ? vec3(1.0, 0.93, 0.60) : vec3(1.0, 0.99, 0.95);
    c = mix(c, shine, smoothstep(0.90, 0.995, spec) * 0.7 * shade);
  }

  if (material == 0) {
    // Stylized highlight bands, painted across the blade and sliding a little with the view.
    float across = v_local.y - v_local.x * 0.85 + reflected.x * 0.22;
    float band = smoothstep(0.08, 0.05, abs(across - 1.88)) + smoothstep(0.04, 0.02, abs(across - 1.68)) * 0.8
               + smoothstep(0.13, 0.07, abs(across - 0.82)) * 0.6;
    c = mix(c, vec3(0.97, 0.99, 1.0), band * 0.42 * mix(0.5, 1.0, lit) * ao);
    float glint = exp(-pow((across - u[13].w) / 0.11, 2.0));
    c += vec3(1.0, 0.97, 0.88) * glint * 0.85;
  } else if (material == 1) {
    float glint = exp(-pow((v_local.y - v_local.x * 0.6 - u[13].w - 0.45) / 0.12, 2.0));
    c += vec3(1.0, 0.85, 0.45) * glint * 0.4;
  } else if (material == 2) {
    // Deep at the girdle, glowing in the heart, each facet with its own value.
    float heart = 1.0 - clamp(extra, 0.0, 1.0);
    float turn = dot(reflected, normalize(vec3(0.35, 0.8, 0.45)));
    float flash = smoothstep(0.35, 0.95, turn);
    c = mix(vec3(0.34, 0.0, 0.24), albedo, clamp(lit * 0.85 + 0.25 + 0.25 * sin(n.x * 9.0 + n.y * 7.0), 0.0, 1.0));
    c += vec3(1.0, 0.22, 0.42) * heart * heart * (0.55 + 0.35 * u[14].w);
    c += vec3(1.0, 0.62, 0.78) * flash * 0.45;
    c += vec3(1.0) * smoothstep(0.93, 0.99, spec);
    c += vec3(0.55, 0.3, 1.0) * fresnel * 0.5;
  } else if (material == 3) {
    c += vec3(1.0, 0.70, 0.45) * pow(spec, 18.0) * 0.28 * shade;
  }

  // A light line on each soft edge.
  vec3 line = material == 0 ? vec3(0.95, 0.99, 1.0) : material == 1 ? vec3(1.0, 0.94, 0.58)
            : material == 3 ? vec3(0.92, 0.60, 0.34) : material == 4 ? vec3(0.93, 0.88, 0.92) : vec3(0.85, 0.98, 0.45);
  float strength = material == 0 ? 0.62 : material == 4 ? 0.34 : material == 5 ? 0.2 : 0.55;
  c = mix(c, line, smoothstep(0.15, 1.0, edge) * strength * mix(0.3, 1.0, lit) * mix(0.3, 1.0, ao));

  // Clean rim light from behind.
  float rim = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.2) * smoothstep(-0.2, 0.6, dot(n, u[15].xyz));
  vec3 rim_color = material == 4 || material == 5 ? vec3(0.62, 0.70, 1.0) : vec3(0.80, 0.86, 1.0);
  c += rim_color * rim * (material == 5 ? 0.25 : 0.62) * mix(0.4, 1.0, ao);

  // Gentle filmic shoulder that keeps the hues saturated.
  vec3 over = max(c - 0.8, 0.0);
  c = min(c, vec3(0.8)) + 0.2 * (1.0 - exp(-over * 4.0));
  fragment = vec4(c, 1.0);
}
