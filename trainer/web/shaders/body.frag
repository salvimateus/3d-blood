//#include common
//#include light

in vec3 v_position;
in vec3 v_normal;
in vec3 v_rest;
in vec3 v_color;
in vec4 v_light;
in float v_occlusion;
flat in int v_material;
flat in mat3 v_head;
in vec4 v_head_light;
out vec4 color;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

// Fades a detail out before it gets smaller than a pixel.
float detail(float frequency) {
  return 1.0 - smoothstep(0.25, 0.7, length(fwidth(v_rest)) * frequency);
}

// How much of a point of the face is lip, with a soft border and no line.
float lipMask(vec3 rest, out float seam) {
  float x = abs(rest.x);
  seam = 0.0;
  if (rest.z < 0.06 || x > 0.029 || rest.y < 1.615 || rest.y > 1.648) return 0.0;
  float line = x < 0.0062 ? mix(1.6308, 1.6317, x / 0.0062) : x < 0.0188 ? mix(1.6317, 1.6324, (x - 0.0062) / 0.0126) : mix(1.6324, 1.6347, clamp((x - 0.0188) / 0.0064, 0.0, 1.0));
  float u = clamp(x / 0.0250, 0.0, 1.0);
  float open = pow(1.0 - u * u, 0.7);
  // Two peaks beside a small dip above, a wider round edge below.
  float high = line + 0.0062 * open + 0.0012 * exp(-pow((x - 0.0058) / 0.0040, 2.0)) * open;
  float low = line - 0.0086 * pow(1.0 - u * u, 0.85);
  float d = min(high - rest.y, rest.y - low);
  seam = exp(-pow((rest.y - line) / 0.0011, 2.0)) * (1.0 - smoothstep(0.022, 0.027, x));
  return smoothstep(-0.0010, 0.0013, d) * (1.0 - smoothstep(0.0205, 0.0262, x));
}

vec3 bumped(vec3 n, float height) {
  vec3 dx = dFdx(v_position);
  vec3 dy = dFdy(v_position);
  vec3 r1 = cross(dy, n);
  vec3 r2 = cross(n, dx);
  float d = dot(dx, r1);
  vec3 tilted = abs(d) * n - sign(d) * (dFdx(height) * r1 + dFdy(height) * r2);
  // Both derivatives can vanish on a sliver, and a zero vector has no direction.
  return dot(tilted, tilted) > 1e-24 ? normalize(tilted) : n;
}

void main() {
  int m = v_material;
  vec3 view = normalize(EYE - v_position);
  vec3 n = normalize(v_normal);
  bool inside = !gl_FrontFacing && dot(n, view) < 0.0;
  if (inside) n = -n;
  if (dot(n, view) < -0.05 && m != 0) n = normalize(n + view * 0.3);

  vec3 base = v_color;
  float rough = 0.55;
  float specular = 0.03;
  float wrap = 0.0;
  float sheen = 0.0;
  float metal = 0.0;
  float ao = v_occlusion;
  float height = 0.0;
  vec3 r = v_rest;

  float seam;
  float lip = m == 0 ? lipMask(v_rest, seam) : 0.0;

  if (m == 0 || m == 1 || m == 15) {
    float big = noise(r * 55.0);
    float fine = noise(r * 620.0);
    base *= 0.95 + 0.10 * big;
    base = mix(base, base * vec3(1.08, 0.86, 0.80), smoothstep(0.55, 0.85, noise(r * 120.0)) * 0.35);
    height = fine * 0.00006 * detail(620.0);
    rough = m == 1 ? 0.62 : m == 15 ? 0.25 : 0.56 + 0.10 * big;
    specular = m == 0 ? 0.022 : 0.018;
    if (m == 0) {
      // Broad and narrow variation of tone, and pores that show on the nose and the cheeks.
      base *= mix(vec3(1.0), vec3(0.90, 0.93, 0.95), smoothstep(0.45, 0.75, noise(r * 210.0)) * 0.6);
      base *= 0.95 + 0.10 * noise(r * 25.0);
      vec3 q = vec3(abs(r.x), r.y, r.z);
      float porous = step(1.55, r.y) * max(exp(-dot(q - vec3(0.0, 1.662, 0.108), q - vec3(0.0, 1.662, 0.108)) / 0.00032),
        exp(-dot(q - vec3(0.036, 1.668, 0.082), q - vec3(0.036, 1.668, 0.082)) / 0.00040));
      float pore = smoothstep(0.66, 0.92, noise(r * 4200.0));
      height -= pore * porous * 0.000045 * detail(4200.0);
      base *= 1.0 - 0.05 * pore * porous * detail(3000.0);
      // Soft patches of warmer and cooler skin.
      float warm = noise(r * 130.0 + 7.0) - 0.5;
      base *= vec3(1.0 + 0.10 * warm, 1.0 - 0.02 * warm, 1.0 - 0.07 * warm) * (0.97 + 0.06 * noise(r * 330.0));
      if (lip > 0.0) {
        // Fine lines across the lips, a darker inner edge and little gloss.
        float lines = noise(vec3(r.x * 2300.0, r.y * 260.0, 3.0));
        vec3 tint = mix(vec3(0.285, 0.118, 0.092), vec3(0.175, 0.062, 0.052), seam * 0.8) * (0.90 + 0.22 * lines);
        base = mix(base, tint, lip * 0.88);
        height = mix(height, lines * 0.00013 * detail(900.0), lip);
        rough = mix(rough, 0.58, lip);
        specular = mix(specular, 0.026, lip);
      }
      // The closed line and the corners, and the shade that the lower lip casts.
      ao *= 1.0 - 0.45 * seam * (1.0 - smoothstep(0.024, 0.028, abs(r.x)));
      ao *= 1.0 - 0.35 * step(0.06, r.z) * exp(-(pow((abs(r.x) - 0.0255) / 0.0028, 2.0) + pow((r.y - 1.6345) / 0.0028, 2.0)));
      ao *= 1.0 - 0.30 * step(0.06, r.z) * exp(-(pow(r.x / 0.0140, 2.0) + pow((r.y - 1.6188) / 0.0028, 2.0)));
    }
  } else if (m == 2 || m == 3 || m == 4) {
    // Knit for the tank top and the socks, a fine woven cloth for the shorts.
    float weave = m == 3 ? noise(r * 900.0) : sin(r.x * 1500.0 + r.z * 1500.0) * 0.5 + 0.5;
    base *= 1.0 + (weave - 0.5) * 0.22 * detail(m == 3 ? 900.0 : 330.0) + (noise(r * 90.0) - 0.5) * 0.08;
    height = weave * 0.00016 * detail(700.0);
    rough = m == 3 ? 0.52 : 0.78;
    specular = 0.025;
    sheen = m == 3 ? 0.20 : 0.34;
    wrap = 0.35;
    if (m == 4) height += (sin(atan(r.z + 0.012, abs(r.x) - 0.142) * 36.0) * 0.5 + 0.5) * 0.0007;
    if (m == 3) {
      // Side stripe and elastic waistband.
      float side = atan(r.z, abs(r.x) - 0.075);
      float stripe = (1.0 - smoothstep(0.085, 0.10, abs(side + 0.04))) * step(0.05, abs(r.x) - 0.075);
      base = mix(base, vec3(0.04, 0.27, 0.31), stripe * (1.0 - smoothstep(1.008, 1.012, r.y)));
      float band = smoothstep(1.012, 1.016, r.y);
      float ribs = sin(atan(r.x, r.z) * 120.0) * detail(140.0);
      base = mix(base, base * (1.3 + 0.18 * ribs), band);
      height *= 1.0 - band;
    }
    if (m == 2) {
      // Ribbed binding along the neck and the arm openings.
      base *= 1.0 - 0.10 * step(0.5, fract(r.y * 260.0)) * (1.0 - smoothstep(1.040, 1.048, r.y)) * detail(260.0);
    }
    if (inside) {
      base *= 0.45;
      sheen = 0.0;
    }
  } else if (m == 5) {
    // Shoe: sole, mesh upper, overlays and seams, all placed in the space of the foot.
    float x = abs(r.x) - 0.142;
    float z = r.z + 0.014;
    vec2 foot = vec2(x * 0.9925 - z * 0.1219, x * 0.1219 + z * 0.9925);
    float y = r.y - smoothstep(0.085, 0.185, foot.y) * 0.014;
    float edge = max(fwidth(y), 0.0004);
    float sole = 1.0 - smoothstep(0.0275 - edge, 0.0275 + edge, y);
    float line = smoothstep(0.0150, 0.0150 + edge, y) * (1.0 - smoothstep(0.0195, 0.0195 + edge, y));
    float toe = smoothstep(0.128, 0.130, foot.y + (y - 0.03) * 0.5);
    float heel = 1.0 - smoothstep(-0.050, -0.048, foot.y + (y - 0.03) * 0.3);
    float panel = (1.0 - smoothstep(0.0, edge, abs(y - 0.050) - 0.012)) * smoothstep(-0.052, -0.040, foot.y) * (1.0 - smoothstep(0.050, 0.095, foot.y + (y - 0.04) * 1.6));
    float tab = heel * smoothstep(0.085, 0.087, y) * (1.0 - smoothstep(0.009, 0.011, abs(foot.x)));
    float seam = 1.0 - smoothstep(0.0, edge * 1.5 + 0.0007, abs(y - 0.066 + (foot.y - 0.02) * 0.22));
    float collar = smoothstep(0.112, 0.114, y);
    base = mix(base, base * 2.4, panel);
    base = mix(base, base * 0.42, max(toe, max(heel, collar)));
    base *= 1.0 - 0.45 * seam * (1.0 - toe);
    base = mix(base, vec3(0.80, 0.24, 0.045), tab);
    base = mix(base, mix(vec3(0.66, 0.65, 0.61), vec3(0.80, 0.24, 0.045), line), sole);
    float mesh = noise(r * 700.0);
    height = mix(mesh * 0.0003 * detail(700.0), sin(r.y * 1300.0) * 0.0001 * detail(210.0), sole);
    base *= mix(0.9 + 0.2 * mesh, 1.0, sole);
    rough = mix(0.55, 0.6, sole);
    specular = 0.04;
    sheen = 0.12 * (1.0 - sole);
  } else if (m == 7 || m == 8 || m == 14) {
    // Strands: thin streaks along the direction that the hair is combed.
    float streak = m == 7 ? noise(vec3(r.x * 900.0, r.y * 150.0, r.z * 110.0)) : noise(r * vec3(950.0, 520.0, 950.0));
    float clump = noise(r * vec3(210.0, 70.0, 60.0));
    base *= mix(1.0, 0.42 + 1.25 * streak, detail(500.0) * (m == 14 ? 0.5 : 1.0)) * (0.8 + 0.4 * clump);
    height = streak * (m == 7 ? 0.0009 : 0.0005) * detail(700.0);
    rough = 0.45;
    specular = m == 7 ? 0.028 : 0.015;
    sheen = 0.0;
    wrap = 0.3;
  } else if (m == 9) {
    // Cornea over a flat iris: the view ray bends at the surface and hits the iris below it.
    float side = sign(v_rest.x);
    vec2 gaze = vec2(u[12].x - side * 0.030, u[12].y);
    mat3 look = mat3(cos(gaze.x), 0.0, -sin(gaze.x), 0.0, 1.0, 0.0, sin(gaze.x), 0.0, cos(gaze.x))
      * mat3(1.0, 0.0, 0.0, 0.0, cos(gaze.y), -sin(gaze.y), 0.0, sin(gaze.y), cos(gaze.y));
    vec3 d = transpose(look) * normalize(v_color);
    vec3 ray = transpose(look) * (transpose(v_head) * refract(-view, n, 0.75));
    float a = acos(clamp(d.z, -1.0, 1.0));
    vec3 hit = d + ray * max((0.888 - d.z) / min(ray.z, -0.3), 0.0);
    float rho = length(hit.xy) / 0.438;
    float around = atan(hit.y, hit.x);
    vec3 white = vec3(0.50, 0.44, 0.40) * (1.0 - 0.45 * smoothstep(0.6, 1.3, a));
    float veins = smoothstep(0.62, 0.9, noise(v_color * vec3(9.0, 22.0, 9.0))) * smoothstep(0.55, 1.1, a);
    white = mix(white, vec3(0.42, 0.16, 0.13), veins * 0.35);
    float fibers = noise(vec3(around * 11.0, rho * 5.0, 1.0)) * 0.6 + noise(vec3(around * 27.0, rho * 9.0, 4.0)) * 0.4;
    vec3 iris = mix(vec3(0.130, 0.062, 0.018), vec3(0.060, 0.070, 0.040), smoothstep(0.35, 0.85, rho)) * (0.45 + 1.15 * fibers);
    // The limbal ring.
    iris *= 1.0 - 0.80 * smoothstep(0.76, 1.0, rho);
    float inside_iris = (1.0 - smoothstep(0.96, 1.06, rho)) * (1.0 - smoothstep(0.52, 0.58, a));
    base = mix(white * (1.0 - 0.35 * (1.0 - smoothstep(0.47, 0.60, a))), iris, inside_iris);
    base = mix(base, vec3(0.003), inside_iris * (1.0 - smoothstep(0.34, 0.40, rho)));
    rough = 0.06;
    specular = 0.030;
    // The upper lid and the lashes shade the top of the eye.
    ao = mix(1.0, 0.30, smoothstep(-0.10, 0.32, v_color.y)) * mix(1.0, 0.62, smoothstep(0.45, 1.05, abs(v_color.x)));
  } else if (m == 16) {
    rough = 0.12;
    specular = 0.06;
    wrap = 1.0;
  } else if (m == 10) {
    metal = 1.0;
    rough = 0.28;
    base *= 0.95 + 0.1 * noise(r * vec3(2000.0, 2000.0, 200.0));
  } else if (m == 11) {
    height = noise(r * 500.0) * 0.0002 * detail(500.0);
    rough = 0.55;
    specular = 0.04;
  } else if (m == 12) {
    metal = 0.6;
    rough = 0.3;
    specular = 0.05;
  } else {
    height = sin((r.y + r.x) * 2400.0) * 0.00015 * detail(380.0);
    rough = 0.6;
    specular = 0.03;
    sheen = 0.2;
  }

  if (height != 0.0) n = bumped(n, height);

  if (m == 0 && v_rest.y < 1.55) {
    vec3 pit = vec3(abs(v_rest.x), v_rest.y, v_rest.z) - vec3(0.185, 1.385, -0.005);
    wrap *= mix(0.25, 1.0, smoothstep(0.055, 0.125, length(pit)));
  }
  float shade = shadowed(v_light);
  if (v_rest.y > 1.56 && u[12].w < 0.5) shade *= mix(0.30, 1.0, underHair(v_head_light, 0.006));
  float ndk = dot(n, KEY);
  float facing = clamp(dot(n, view), 0.0, 1.0);
  vec3 key = vec3(1.0, 0.94, 0.86) * 2.35;
  vec3 fill_dir = normalize(vec3(view.z, 0.15, -view.x) * 0.75 + view * 0.6);
  vec3 fill = vec3(0.62, 0.72, 0.90) * 0.55;

  vec3 lit = vec3(clamp(ndk, 0.0, 1.0));
  if (wrap > 0.0) {
    // Light wraps further in red than in blue, as it does under skin.
    vec3 w = vec3(0.45, 0.20, 0.12) * wrap;
    lit = clamp((ndk + w) / (1.0 + w), 0.0, 1.0);
    lit *= lit * (1.0 + w) * 0.35 + 0.65;
  }
  vec3 direct = key * lit * mix(vec3(wrap > 0.9 ? 0.15 : 0.085, 0.085, wrap > 0.9 ? 0.07 : 0.085), vec3(1.0), shade);
  direct += fill * clamp(dot(n, fill_dir) * 0.6 + 0.4, 0.0, 1.0) * mix(0.55, 1.0, ao);
  vec3 ambient = mix(vec3(0.20, 0.17, 0.15), vec3(0.36, 0.41, 0.50), n.y * 0.5 + 0.5) * ao;

  // Under the skin the light turns warm where it ends.
  if (wrap > 0.9) direct += key * vec3(0.10, 0.026, 0.008) * exp(-ndk * ndk * 16.0) * mix(0.25, 1.0, shade);
  vec3 diffuse = base * (1.0 - metal) * (direct * mix(0.75, 1.0, ao) + ambient);

  // Sweat shows after a while: a tighter, brighter sheen.
  if (wrap > 0.9) {
    float drops = smoothstep(0.80, 0.93, noise(r * 330.0)) * u[12].z;
    rough = mix(rough, 0.30, max(u[12].z * 0.45, drops));
    specular += 0.012 * u[12].z + 0.03 * drops;
  }
  vec3 h = normalize(KEY + view);
  float a2 = pow(rough, 4.0);
  float ndh = clamp(dot(n, h), 0.0, 1.0);
  float d = a2 / (3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0));
  vec3 f0 = mix(vec3(specular), base, metal);
  vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(view, h), 0.0, 1.0), 5.0);
  vec3 spec = key * fresnel * min(d, 40.0) * 0.25 * clamp(ndk, 0.0, 1.0) * shade;

  if (wrap > 0.9) {
    // A second, sharper lobe of the oily layer.
    float a3 = 0.012;
    float d2 = a3 / (3.14159 * pow(ndh * ndh * (a3 - 1.0) + 1.0, 2.0));
    spec += key * fresnel * min(d2, 30.0) * 0.040 * clamp(ndk, 0.0, 1.0) * shade * (0.6 + 0.8 * noise(r * 480.0));
  }

  // Studio reflection: the backdrop, a ceiling softbox and a side strip.
  vec3 mirror = reflect(-view, n);
  vec3 environment = mix(vec3(0.16, 0.14, 0.13), backdrop(mirror) * 1.3, smoothstep(-0.25, 0.1, mirror.y));
  environment += vec3(1.6) * smoothstep(0.80 - rough * 0.3, 0.95, mirror.y);
  environment += vec3(1.1, 1.05, 1.0) * smoothstep(0.86 - rough * 0.3, 0.97, dot(mirror, normalize(KEY + vec3(0.0, -0.2, 0.0))));
  vec3 reflected = environment * (f0 + (1.0 - f0) * pow(1.0 - facing, 5.0) * (1.0 - rough)) * mix(1.0, 0.35, rough * (1.0 - metal)) * ao;

  float back = clamp(dot(n, RIM), 0.0, 1.0);
  vec3 rim = vec3(0.75, 0.85, 1.05) * pow(1.0 - facing, 3.0) * back * 1.5 * mix(0.3, 1.0, ao) * (base * 1.5 + 0.06);
  vec3 cloth = base * sheen * pow(1.0 - facing, 3.0) * 2.4 * ao;

  vec3 c = diffuse + spec * mix(0.4, 1.0, ao) + reflected + rim + cloth;
  if (m == 9) {
    // The lid shade, and one soft catch light on the wet cornea.
    c *= ao;
    vec3 glint = normalize(view + KEY * 0.50 + vec3(0.0, 0.10, 0.0));
    c += vec3(1.3) * smoothstep(0.9962, 0.9986, dot(n, glint));
  }
  if (u[12].w > 0.5) {
    vec3 soft = normalize(view + vec3(0.0, 0.55, 0.0));
    vec3 side = normalize(vec3(view.z, 0.2, -view.x));
    float lit = 0.62 * max(dot(n, soft), 0.0) + 0.16 * max(dot(n, side), 0.0) + 0.16 * max(dot(n, vec3(-side.x, 0.2, -side.z)), 0.0);
    float gloss = pow(max(dot(n, normalize(soft + view)), 0.0), 30.0) * 0.06;
    c = vec3(0.40) * (lit + 0.22 * mix(0.6, 1.0, n.y * 0.5 + 0.5)) * mix(0.45, 1.0, v_occlusion) + gloss;
  }
  color = vec4(tone(c), 1.0);
}
