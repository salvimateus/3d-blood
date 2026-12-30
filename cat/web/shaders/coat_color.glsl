// The tabby pattern, in the coat space of each part. It mirrors the shape numbers of shape.blood.
const vec2 EYE_AT = vec2(0.205, -0.025);
const vec2 EYE_R = vec2(0.132, 0.134);

// Top and bottom of the eye opening, in eye units. Both lids travel together as arches and meet
// in one curve: an arch when content, a cup when asleep.
vec2 lid_curves(float x, float side) {
  float shut = u[9].w;
  float x2 = min(x * x, 1.0);
  float meet = mix(-0.02 - 0.36 * (1.0 - x2), -0.34 + 0.36 * (1.0 - x2), u[10].y);
  float top = mix(0.86, 0.14, shut) - mix(0.30, 0.44, smoothstep(0.0, 0.5, shut)) * x2 - 0.03 * x * side;
  float bottom = mix(-0.93, -0.06, shut) + mix(0.24, -0.48, smoothstep(0.0, 0.45, shut)) * x2;
  float morph = smoothstep(0.72, 1.0, shut);
  return mix(vec2(top, bottom), vec2(meet), morph);
}

float eye_distance(vec3 p) {
  return length((vec2(abs(p.x), p.y) - EYE_AT) / EYE_R);
}

float stripe(float d, float width) {
  return 1.0 - smoothstep(width * 0.45, width * 1.5, d);
}

vec3 head_color(vec3 p) {
  vec3 cream = u[14].rgb, orange = u[15].rgb, dark = u[16].rgb, white = u[17].rgb, pink = u[18].rgb;
  vec2 m = vec2(abs(p.x), p.y);
  float wobble = (noise(p * 38.0) - 0.5) * 0.020;
  vec3 color = mix(cream, orange, smoothstep(-0.14, 0.12, p.y + wobble * 3.0));
  color = mix(color, mix(orange, cream, 0.35), smoothstep(0.05, -0.2, p.z));
  // Light spectacles around the eyes.
  color = mix(color, mix(cream, white, 0.45), smoothstep(1.75, 1.15, eye_distance(p)) * 0.8);

  // The tabby M on the forehead, and three lines that run over the crown.
  float front = smoothstep(0.05, 0.2, p.z);
  float em = min(segment(m, vec2(0.165, 0.150), vec2(0.128, 0.335)), segment(m, vec2(0.128, 0.335), vec2(0.0, 0.205)));
  color = mix(color, dark, stripe(em + wobble, 0.020) * front);
  float crown = min(abs(p.x), min(abs(m.x - 0.105 - (p.y - 0.4) * 0.1), abs(m.x - 0.225 - (p.y - 0.34) * 0.5)));
  color = mix(color, dark, stripe(crown + wobble, 0.021) * smoothstep(0.33, 0.41, p.y));
  // Cheek lines that sweep back from the eyes.
  float cheek = min(segment(m, vec2(0.350, -0.055), vec2(0.56, -0.015)), segment(m, vec2(0.345, -0.135), vec2(0.56, -0.150)));
  color = mix(color, dark, stripe(cheek + wobble, 0.018) * smoothstep(-0.08, 0.12, p.z) * 0.92);
  float brow = segment(m, vec2(0.205, 0.185), vec2(0.34, 0.215));
  color = mix(color, dark, stripe(brow + wobble, 0.016) * front * 0.7);

  // White muzzle, chin, throat and a thin blaze up the nose.
  float muzzle = length(vec3(p.x * 0.78, (p.y + 0.215) * 1.12, (p.z - 0.45) * 0.75));
  float blaze = smoothstep(0.050, 0.016, abs(p.x) + wobble + max(p.y + 0.08, 0.0) * 0.22) * smoothstep(0.07, -0.08, p.y) * smoothstep(0.25, 0.4, p.z);
  float throat = smoothstep(-0.215, -0.30, p.y + wobble * 2.0 - abs(p.x) * 0.12);
  color = mix(color, white, max(max(smoothstep(0.205, 0.150, muzzle + wobble), blaze), throat));

  // Pink inside the ears.
  float inside = segment(m, vec2(0.240, 0.372), vec2(0.376, 0.568));
  float taper = mix(0.078, 0.022, clamp((p.y - 0.372) / 0.17, 0.0, 1.0));
  float ear = smoothstep(taper + 0.022, taper - 0.012, inside + wobble * 0.5) * smoothstep(-0.02, 0.025, p.z) * smoothstep(0.31, 0.36, p.y);
  color = mix(color, pink, ear);
  float tip = smoothstep(0.56, 0.70, p.y) * (1.0 - ear);
  return mix(color, dark, tip * 0.22);
}

vec3 body_color(vec3 p) {
  vec3 cream = u[14].rgb, orange = u[15].rgb, dark = u[16].rgb, white = u[17].rgb;
  float wobble = noise(p * 9.0) - 0.5;
  vec3 color = mix(cream, orange, smoothstep(-0.05, 0.3, abs(p.x) - p.z * 0.6 + wobble * 0.3));
  float bands = smoothstep(0.45, 0.9, sin(p.y * 27.0 + abs(p.x) * 7.0 + wobble * 4.0));
  float back = smoothstep(0.10, -0.08, p.z - abs(p.x) * 0.55);
  color = mix(color, dark, bands * back);
  // White bib, belly and hind toes.
  float bib = smoothstep(0.270, 0.125, abs(p.x) + wobble * 0.09 - max(0.75 - abs(p.y - 0.62) * 2.2, 0.0) * 0.06) * smoothstep(-0.02, 0.14, p.z);
  float toes = smoothstep(0.24, 0.30, p.z + wobble * 0.05) * smoothstep(0.22, 0.14, p.y);
  return mix(color, white, max(bib, toes));
}

vec3 bean_color(vec3 p, vec3 color, out float bare) {
  float d = 10.0;
  for (int i = 0; i < 4; i++) {
    float k = float(i) - 1.5;
    d = min(d, length(p - vec3(k * 0.052, -0.070, 0.079 - abs(k) * 0.020)) - 0.0215);
  }
  d = min(d, (length((p - vec3(0.0, -0.080, -0.018)) / vec3(0.052, 0.030, 0.042)) - 1.0) * 0.032);
  bare = smoothstep(0.006, -0.002, d) * step(p.y, -0.052);
  return mix(color, u[18].rgb * 1.08, bare);
}

// Coat color; `bare` is the part of the spot where no hair grows.
vec3 coat_color(vec4 look, float t, out float bare) {
  vec3 p = look.xyz;
  int part = int(look.w + 0.5);
  bare = 0.0;
  if (part == 1) {
    // Fur grows everywhere but in the opening, so the lids are part of the coat.
    if (p.z > 0.22 && eye_distance(p) < 0.97) {
      float side = sign(p.x);
      vec2 q = (p.xy - vec2(side * EYE_AT.x, EYE_AT.y)) / EYE_R;
      vec2 lid = lid_curves(q.x, side);
      bare = step(lid.y + 0.03, q.y) * step(q.y, lid.x - 0.03);
    }
    return head_color(p);
  }
  if (part == 0) return body_color(p);
  if (part == 2 || part == 3) {
    // Soft grooves part the toes.
    float groove = min(abs(p.x), abs(abs(p.x) - 0.053));
    vec3 paw = mix(u[17].rgb, u[17].rgb * vec3(0.52, 0.40, 0.36), smoothstep(0.0075, 0.002, groove) * smoothstep(0.055, 0.095, p.z) * smoothstep(-0.05, -0.02, p.y));
    return bean_color(p, paw, bare);
  }
  float wobble = noise(p * 14.0) - 0.5;
  if (part == 6) {
    float bands = smoothstep(0.15, 0.75, sin(p.y * 24.0 + wobble * 3.0));
    vec3 color = mix(mix(u[15].rgb, u[14].rgb, 0.25), u[16].rgb, bands);
    return mix(color, u[14].rgb, smoothstep(0.84, 0.91, t + wobble * 0.05));
  }
  // The front legs are white, one piece with the bib.
  return u[17].rgb;
}
