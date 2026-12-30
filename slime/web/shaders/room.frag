//#include common
uniform sampler2D u_goo;
in vec3 v_position;
in vec3 v_local;
in vec3 v_normal;
in vec2 v_uv;
flat in int v_style;
out vec4 color;

// Albedo and gloss of a surface at a point given in its own plane.
vec4 surface(int style, vec2 q, vec3 p, vec3 n) {
  if (style == 0) {
    float plank = floor(q.y * 0.62);
    float shift = hash(vec2(plank, 3.0)) * 9.0;
    float grain = noise(vec2((q.x + shift) * 1.3, q.y * 14.0)) * 0.55 + noise(vec2((q.x + shift) * 5.0, q.y * 46.0)) * 0.45;
    vec3 wood = mix(vec3(0.30, 0.13, 0.055), vec3(0.62, 0.34, 0.15), grain * 0.8 + hash(vec2(plank, 1.0)) * 0.35);
    float seam = smoothstep(0.0, 0.035, abs(fract(q.y * 0.62) - 0.5) * -1.0 + 0.5);
    float cut = smoothstep(0.0, 0.02, abs(fract((q.x + shift) * 0.14) - 0.5) * -1.0 + 0.5);
    wood *= mix(0.45, 1.0, seam * cut);
    // A round play mat in each room.
    for (int i = 0; i < 3; i++) {
      vec2 c = i == 0 ? vec2(-9.6, 1.2) : i == 1 ? vec2(0.0, 0.4) : vec2(9.0, 0.2);
      float d = length((q - c) * vec2(1.0, 1.25));
      if (d < 3.3) {
        vec3 weave = i == 0 ? vec3(0.16, 0.22, 0.45) : i == 1 ? vec3(0.45, 0.13, 0.18) : vec3(0.10, 0.34, 0.30);
        float ring = step(0.5, fract(d * 1.6));
        weave = mix(weave, weave * 1.5 + 0.05, ring) * (0.86 + 0.28 * noise(q * 22.0));
        wood = mix(wood, weave, smoothstep(3.3, 3.22, d));
      }
    }
    // The drain under the floor grate.
    float hole = length(q - vec2(8.2, -5.8));
    wood = mix(wood, vec3(0.12, 0.12, 0.13), smoothstep(0.56, 0.53, hole));
    wood = mix(wood, vec3(0.004, 0.003, 0.003), smoothstep(0.44, 0.40, hole));
    return vec4(wood, 0.35);
  }
  if (style == 1) {
    vec3 paper = vec3(0.17, 0.20, 0.38);
    float stripe = smoothstep(0.02, 0.05, abs(fract(q.x * 0.8) - 0.5));
    paper *= mix(1.18, 1.0, stripe);
    vec2 cell = floor(q * 1.1);
    vec2 f = fract(q * 1.1) - 0.5 - (vec2(hash(cell), hash(cell + 7.0)) - 0.5) * 0.6;
    float star = smoothstep(0.09, 0.02, abs(f.x) * abs(f.y) * 30.0 + length(f) * 0.5);
    paper += vec3(0.5, 0.42, 0.2) * star * step(0.55, hash(cell + 3.0));
    if (q.y < 1.1) paper = vec3(0.45, 0.31, 0.22) * (0.9 + 0.1 * step(0.06, abs(fract(q.x * 1.7) - 0.5)));
    return vec4(paper, 0.05);
  }
  if (style >= 2 && style <= 4) {
    // Wooden crates: planks, a frame and nails.
    vec3 base = style == 2 ? vec3(0.20, 0.085, 0.045) : style == 3 ? vec3(0.085, 0.085, 0.10) : vec3(0.30, 0.19, 0.075);
    vec2 cell = fract(q / 1.3) - 0.5;
    float plank = floor(q.y / 0.26);
    float grain = noise(vec2(q.x * 3.0 + plank * 7.0, q.y * 40.0)) * 0.5 + noise(vec2(q.x * 11.0, q.y * 90.0 + plank)) * 0.3;
    base *= 0.6 + grain * 0.75 + hash(vec2(plank, 2.0)) * 0.2;
    base *= mix(0.35, 1.0, smoothstep(0.0, 0.03, 0.13 - abs(fract(q.y / 0.26) - 0.5) * 0.26));
    float frame = smoothstep(0.37, 0.39, max(abs(cell.x), abs(cell.y)));
    base = mix(base, base * 1.45 + 0.01, frame);
    base *= 1.0 - 0.7 * smoothstep(0.012, 0.0, abs(max(abs(cell.x), abs(cell.y)) - 0.37));
    float nail = smoothstep(0.03, 0.015, length(abs(cell) - 0.435));
    base = mix(base, vec3(0.16, 0.14, 0.13), nail);
    return vec4(base, 0.12);
  }
  if (style == 5) {
    // Shelves of old books: each spine has its own width, height, leather and bands.
    float shelf = floor(q.y / 0.85);
    float within = fract(q.y / 0.85) * 0.85;
    float along = q.x / 0.19 + noise(vec2(q.x * 2.3, shelf * 5.0)) * 1.4;
    float id = floor(along);
    float pick = hash(vec2(id, shelf));
    vec3 leather = pick < 0.3 ? vec3(0.17, 0.035, 0.028) : pick < 0.55 ? vec3(0.03, 0.075, 0.055) : pick < 0.8 ? vec3(0.11, 0.07, 0.04) : vec3(0.035, 0.04, 0.09);
    leather *= 0.65 + 0.55 * noise(q * 31.0) + 0.3 * hash(vec2(id, shelf + 9.0));
    float round_ = sin(fract(along) * 3.14159);
    leather *= 0.35 + 0.75 * sqrt(max(round_, 0.0));
    float tall = 0.56 + 0.2 * hash(vec2(id + 3.0, shelf));
    float band = smoothstep(0.012, 0.004, abs(within - 0.16)) + smoothstep(0.012, 0.004, abs(within - tall * 0.72));
    leather = mix(leather, vec3(0.34, 0.26, 0.10), band * step(0.45, hash(vec2(id, shelf + 2.0))));
    if (within > tall) leather = vec3(0.008, 0.006, 0.008) + vec3(0.05, 0.04, 0.03) * smoothstep(tall + 0.04, tall, within);
    if (within < 0.07) leather = vec3(0.10, 0.055, 0.03) * (0.7 + 0.6 * noise(q * vec2(4.0, 50.0)));
    return vec4(leather, 0.15);
  }
  if (style == 14) {
    float crumbs = step(0.45, noise(p.xz * 14.0)) * 0.6 + step(0.6, noise(p.xz * 41.0)) * 0.4;
    float patch_ = smoothstep(0.25, 0.6, noise(p.xz * 2.2) + 0.35);
    return vec4(mix(vec3(0.13, 0.07, 0.04), vec3(0.72, 0.74, 0.8), crumbs * patch_), 0.3);
  }
  if (style == 6) {
    float d = length(v_local.xy - vec2(0.0, 2.8));
    vec3 base = d < 0.3 ? vec3(0.8, 0.04, 0.03) : d < 0.4 ? vec3(0.85) : vec3(0.95, 0.7, 0.05);
    return vec4(base, 0.6);
  }
  if (style == 7) {
    float diagonal = step(0.5, fract((q.x + q.y) * 0.9));
    return vec4(mix(vec3(0.75, 0.5, 0.04), vec3(0.06, 0.05, 0.08), diagonal), 0.4);
  }
  if (style == 8) {
    float rim = smoothstep(0.82, 0.86, max(abs(p.x - 8.1), abs(p.z - 3.2)));
    float mark = smoothstep(0.03, 0.0, abs(length(p.xz - vec2(8.1, 3.2)) - 0.55));
    return vec4(mix(vec3(0.45, 0.48, 0.55), vec3(0.95, 0.65, 0.1), max(rim, mark)), 0.7);
  }
  if (style == 9) return vec4(0.55, 0.45, 0.2, 0.9);
  if (style == 11) {
    float band = step(1.45, p.y);
    vec3 base = 0.5 + 0.5 * cos(6.28 * (floor(p.x * 1.7 + p.z * 1.7) * 0.17 + vec3(0.0, 0.33, 0.67)));
    return vec4(mix(base * 0.75, vec3(0.8, 0.58, 0.38), band), 0.45);
  }
  if (style == 12) return vec4(0.08, 0.07, 0.09, 0.6);
  return vec4(0.5, 0.5, 0.5, 0.2);
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u_eye - v_position);
  // Walls that stand between the camera and the slime open a hole.
  if (v_style == 5 || v_style == 12 || v_style == 13) {
    vec3 ray = u_center - u_eye;
    float reach = length(ray);
    ray /= reach;
    float along = dot(v_position - u_eye, ray);
    if (along > 0.0 && along < reach - u_radius * 1.2) {
      float off = length(v_position - u_eye - ray * along);
      if (off < u_radius * 0.8 + 0.15) discard;
    }
  }
  if (v_style == 13) {
    float inner = gl_FrontFacing ? 0.55 : 1.0;
    color = vec4(vec3(2.6, 1.35, 0.55) * inner * (0.75 + 0.25 * smoothstep(2.7, 3.55, v_local.y)), length(v_position - u_eye));
    return;
  }
  vec3 local = v_style == 7 || v_style == 6 ? v_local : v_position;
  vec2 q = abs(n.y) > 0.6 ? local.xz : abs(n.x) > 0.6 ? local.zy : local.xy;

  vec4 goo = vec4(0.0);
  vec2 slope = vec2(0.0);
  float depth = 0.0;
  if (v_uv.x >= 0.0) {
    goo = texture(u_goo, v_uv);
    // A blurred thickness with a sharp threshold: the edge of the film stays round and smooth.
    vec2 texel = 1.0 / vec2(textureSize(u_goo, 0));
    depth = goo.a * 0.2;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vec2 dir = vec2(cos(a), sin(a));
      float near = texture(u_goo, v_uv + dir * texel * 3.0).a;
      float far = texture(u_goo, v_uv + dir * texel * 6.5).a;
      depth += near * 0.06 + far * 0.04;
      slope += dir * (near * 0.12 + far * 0.2);
    }
  }
  float thick = smoothstep(0.17, 0.25, depth);
  // The goo bends what lies under it.
  vec4 base = surface(v_style, q - slope * 0.3 * thick, v_position, n);

  float shadow = contactShadow(v_position, n);
  if (n.y > 0.6) {
    vec3 ray = lampPosition(1) - v_position;
    float span = length(ray);
    ray /= span;
    for (int i = 0; i < u_ballCount; i++) {
      vec3 d = u_balls[i].xyz - v_position;
      float along = dot(d, ray);
      if (along <= 0.05 || along >= span) continue;
      float off = length(d - ray * along);
      float soft = u_balls[i].w * 0.55 + along * 0.06;
      shadow *= mix(0.5, 1.0, smoothstep(u_balls[i].w - soft * 0.5, u_balls[i].w + soft, off));
    }
  }
  float corner = 1.0;
  if (abs(n.y) > 0.6) corner = mix(0.55, 1.0, smoothstep(0.0, 1.0, v_position.z + 7.0));
  else corner = mix(0.6, 1.0, smoothstep(0.0, 0.9, v_position.y));
  vec3 lit = base.rgb * lighting(v_position, n, shadow) * shadow * corner;

  vec3 bounce = reflect(-view, n);
  float fresnel = 0.03 + 0.3 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
  lit += environment(bounce) * fresnel * base.a * 0.5 * shadow;

  if (thick > 0.001) {
    vec3 t = abs(n.y) > 0.6 ? vec3(1, 0, 0) : abs(n.x) > 0.6 ? vec3(0, 0, 1) : vec3(1, 0, 0);
    vec3 b = abs(n.y) > 0.6 ? vec3(0, 0, 1) : vec3(0, 1, 0);
    vec3 bumped = normalize(n - (t * slope.x + b * slope.y) * 1.5 - (t * (noise(q * 2.6) - 0.5) + b * (noise(q * 2.6 + 9.0) - 0.5)) * 0.06);
    float wet = smoothstep(0.3, 0.75, depth);
    vec3 film = lit * mix(vec3(1.0), goo.rgb * 1.2, 0.8) + goo.rgb * goo.rgb * lighting(v_position, bumped, 1.0) * 0.3 + goo.rgb * u_glow * 0.06;
    vec3 half_ = normalize(view + MOON);
    vec3 lamp = normalize(lampPosition(v_position.x < -4.7 ? 0 : v_position.x < 5.1 ? 1 : 2) - v_position);
    film += (vec3(0.6, 0.7, 1.0) * pow(max(dot(bumped, half_), 0.0), 260.0) * 0.9 + vec3(1.0, 0.7, 0.4) * pow(max(dot(bumped, normalize(view + lamp)), 0.0), 220.0) * 0.8) * wet;
    film += environment(reflect(-view, bumped)) * (0.03 + 0.2 * pow(1.0 - max(dot(bumped, view), 0.0), 3.0)) * wet;
    // A brighter rim where the film ends.
    film += goo.rgb * 0.14 * thick * (1.0 - smoothstep(0.2, 0.55, depth));
    lit = mix(lit, film, thick);
  }

  color = vec4(lit, length(v_position - u_eye));
}
