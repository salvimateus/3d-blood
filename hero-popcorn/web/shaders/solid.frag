//#include common
uniform highp sampler2DShadow u_shadow;

in vec3 v_world;
in vec3 v_normal;
in vec3 v_color;
in vec2 v_uv;
in float v_ao;
flat in int v_material;

out vec4 color;

const int SKIN = 0, CLOTH = 1, STRIPES = 2, METAL = 3, LEATHER = 5, GLOSS = 6, GLOW = 7, HAIR = 8, KERNEL = 9, VEST = 10, PODIUM = 11, GROUND = 12;

float shadow(vec3 n) {
  vec4 p = LIGHT_PROJECTION * vec4(v_world + n * 0.025, 1.0);
  vec3 q = p.xyz / p.w * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
  float texel = 1.4 / float(textureSize(u_shadow, 0).x);
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) lit += texture(u_shadow, vec3(q.xy + vec2(x, y) * texel, q.z - 0.0022));
  }
  return lit / 9.0;
}

// Edge of a band, one pixel wide.
float band(float x) {
  float w = fwidth(x) * 0.8 + 1e-5;
  return smoothstep(-w, w, x);
}

vec3 stripes(vec3 paint, float turns) {
  float wave = sin(turns * 6.2831853);
  return mix(paint, vec3(0.98, 0.94, 0.85), band(wave));
}

vec3 vest() {
  float side = abs(v_uv.x - 0.75);
  float open = clamp((v_uv.y - 0.50) * 0.25, 0.0, 0.11);
  vec3 c = stripes(vec3(0.90, 0.10, 0.12), v_uv.x * 18.0 + 0.25);
  c = mix(c, vec3(0.99, 0.95, 0.86), band(open - side) * step(0.5, v_uv.y));
  // Piping along the opening and two chunky buttons.
  float piping = band(0.011 - abs(side - open - 0.008)) * step(0.52, v_uv.y);
  c = mix(c, vec3(0.45, 0.03, 0.08), piping);
  for (int i = 0; i < 2; i++) {
    vec2 d = vec2((v_uv.x - 0.75) * 3.2, v_uv.y - 0.60 - float(i) * 0.10);
    c = mix(c, vec3(1.0, 0.76, 0.06), band(0.022 - length(d)));
  }
  return mix(vec3(0.12, 0.17, 0.42), c, band(v_uv.y - 0.40));
}

void main() {
  // Props of the fair add 32 to their material.
  bool prop = v_material >= 32;
  int m = prop ? v_material - 32 : v_material;
  vec3 n = normalize(v_normal);
  vec3 view = normalize(u[8].xyz - v_world);
  vec3 base = v_color;
  float gloss = 28.0, shine = 0.22, reflect_amount = 0.04, wrap = 0.18;
  if (m == STRIPES) base = stripes(v_color, v_uv.x * 14.0);
  if (m == GROUND && n.y > 0.7) {
    // Big tiles with a lighter inset.
    vec2 tile = v_world.xz * 0.5;
    float check = mod(floor(tile.x) + floor(tile.y), 2.0);
    vec2 edge = abs(fract(tile) - 0.5);
    base *= (0.90 + 0.12 * check) * (1.0 + 0.06 * (1.0 - band(max(edge.x, edge.y) - 0.42)));
  }
  if (m == VEST) base = vest();
  if (m == SKIN) {
    gloss = 22.0; shine = 0.20; wrap = 0.35;
    // Warmer cheeks, painted by the position on the head.
    vec3 d = v_normal;
    base = mix(base, vec3(0.80, 0.30, 0.22), 0.30 * smoothstep(0.90, 1.0, dot(n, normalize(vec3(sign(d.x) * 0.62, -0.18, 0.76)))));
  }
  if (m == LEATHER) { gloss = 36.0; shine = 0.42; reflect_amount = 0.08; }
  if (m == GLOSS) { gloss = 140.0; shine = 0.9; reflect_amount = 0.09; }
  if (m == HAIR) { gloss = 18.0; shine = 0.30; wrap = 0.3; }
  if (m == KERNEL) { gloss = 14.0; shine = 0.15; wrap = 0.55; }

  vec3 albedo = linear(base);
  float ao = v_ao;
  float lit = shadow(n);
  if (m == PODIUM) {
    float r = length(v_world.xz);
    if (n.y > 0.9) {
      albedo *= mix(1.55, 0.72, smoothstep(0.1, 1.3, r));
      float star = smoothstep(0.0, 0.3, sin(atan(v_world.z, v_world.x) * 12.0));
      albedo *= 1.0 + 0.16 * star * step(r, 1.04);
      for (int i = 11; i < 19; i++) {
        vec3 to = u[i].xyz - v_world;
        float d2 = max(dot(to, to), u[i].w * u[i].w);
        ao *= 1.0 - min(u[i].w * u[i].w / d2 * max(to.y, 0.0) / sqrt(d2), 0.8) * 0.72;
      }
    }
    gloss = 40.0; shine = 0.25;
  } else if (!prop && u[9].w < 0.5) {
    ao *= mix(0.62, 1.0, smoothstep(-0.05, 0.55, v_world.y));
  }

  float facing = dot(n, KEY);
  float diffuse = clamp((facing + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 sun = vec3(1.0, 0.91, 0.78) * 1.95;
  // Sky from above, violet shade and a warm bounce from below.
  vec3 ambient = mix(vec3(0.34, 0.17, 0.30), vec3(0.34, 0.44, 0.90), n.y * 0.5 + 0.5) * 0.85;
  vec3 fill = vec3(0.45, 0.55, 1.0) * max(dot(n, normalize(vec3(0.8, 0.15, 0.55))), 0.0) * 0.28;
  // Popcorn stays bright, so that the small pieces do not turn muddy.
  float soft = mix(1.0, lit, m == KERNEL ? 0.35 : 0.86);
  vec3 result = albedo * (sun * diffuse * soft + (ambient + fill) * ao);
  // A saturated terminator, as if light passed through the surface.
  if (m == SKIN || m == KERNEL) result += albedo * vec3(0.55, 0.12, 0.05) * smoothstep(0.55, 0.0, abs(facing));

  vec3 half_way = normalize(KEY + view);
  float highlight = pow(max(dot(n, half_way), 0.0), gloss) * shine;
  result += vec3(1.0, 0.95, 0.88) * highlight * soft * 1.6;

  float grazing = 1.0 - max(dot(n, view), 0.0);
  vec3 mirrored = reflect(-view, n);
  if (m == METAL) {
    result = albedo * environment(mirrored, 0.12) * (0.55 + 0.45 * ao) * mix(0.78, 1.0, lit);
    result += albedo * diffuse * soft * 0.55;
    result += vec3(1.0, 0.92, 0.75) * pow(max(dot(n, half_way), 0.0), 90.0) * 2.4 * soft;
  } else {
    result += environment(mirrored, 0.35) * (reflect_amount + 0.25 * pow(grazing, 5.0)) * ao * 0.35;
  }

  // Two rim lights behind the hero: cyan on one side, magenta on the other.
  if (m != PODIUM) {
    vec3 right = normalize(cross(-view, vec3(0.0, 1.0, 0.0)));
    float rim = smoothstep(0.52, 0.92, grazing) * mix(0.45, 1.0, ao);
    float side = dot(n, right);
    result += rim * (vec3(0.20, 0.95, 1.5) * smoothstep(0.0, 0.7, side) + vec3(1.4, 0.28, 0.75) * smoothstep(0.1, 0.8, -side)) * (0.22 + albedo * 0.9) * (prop ? 0.22 : 1.0);
  }

  result += vec3(1.0, 0.55, 0.15) * u[9].z * max(dot(n, normalize(u[10].xyz - v_world)), 0.0) * albedo * 2.2 / (1.0 + 4.0 * dot(u[10].xyz - v_world, u[10].xyz - v_world));
  if (m == GLOW) result = albedo * 1.3;
  vec3 shown = tone(result);
  // Distance haze of the game, in the colors of the horizon.
  if (u[9].w > 0.5) shown = mix(shown, vec3(0.66, 0.60, 0.78), smoothstep(28.0, 150.0, distance(u[8].xyz, v_world)) * 0.85);
  color = vec4(shown, 1.0);
}
