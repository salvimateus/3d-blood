//#include common
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vLocalNormal;
in vec3 vColor;
in vec3 vHalf;
in float vGlow;
flat in int vMaterial;
out vec4 color;

vec3 haze(vec3 lit, vec3 p) {
  // The haze depends on the depth behind the field, not on the camera, so a far view stays clear.
  float f = 1.0 - exp(-max(-p.z - 26.0, 0.0) * 0.016);
  return mix(lit, vec3(0.62, 0.47, 0.52), f * 0.8);
}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 view = normalize(uEye.xyz - vWorld);
  int m = vMaterial;
  vec3 albedo = vColor * vColor * 1.15;
  float rough = 0.7;
  float metal = 0.0;
  float glow = 0.0;

  // The two directions of the face that this pixel lies on, and the distance to its edges.
  vec3 an = abs(vLocalNormal);
  vec2 face = an.x > an.y && an.x > an.z ? vLocal.zy : an.y > an.z ? vLocal.xz : vLocal.xy;
  vec2 size = an.x > an.y && an.x > an.z ? vHalf.zy : an.y > an.z ? vHalf.xz : vHalf.xy;
  vec2 edge2 = size - abs(face);
  float edge = min(edge2.x, edge2.y);
  float grain = noise(vLocal * 9.0 + vHalf * 13.0);

  if (m == 0) {
    albedo *= 0.78 + 0.3 * noise(vLocal * 3.0 + vColor * 40.0) + 0.18 * step(0.72, noise(vLocal * 22.0));
    albedo *= 0.72 + 0.28 * smoothstep(0.02, 0.12, edge + 0.04 * grain);
    rough = 0.85;
  } else if (m == 1) {
    albedo *= 0.8 + 0.35 * grain;
    albedo = mix(albedo, vec3(0.62, 0.55, 0.46), smoothstep(0.05, 0.025, edge) * 0.8);
  } else if (m == 2) {
    // Growth rings along the longest side.
    vec3 a = vLocal;
    vec3 h = vHalf;
    float along = h.x >= h.y && h.x >= h.z ? a.x : h.y >= h.z ? a.y : a.z;
    vec2 across = h.x >= h.y && h.x >= h.z ? a.yz : h.y >= h.z ? a.xz : a.xy;
    float ring = sin(length(across + vec2(0.13, 0.31)) * 46.0 + noise(vec3(across * 6.0, along * 1.3)) * 6.0);
    albedo *= 0.86 + 0.22 * ring * 0.5 + 0.22 * noise(vec3(across * 26.0, along * 2.0));
    albedo *= 0.75 + 0.25 * smoothstep(0.015, 0.07, edge);
    rough = 0.55;
  } else if (m == 4) {
    float crack = smoothstep(0.035, 0.0, abs(noise(vLocal * 3.2 + vHalf * 7.0) - 0.5));
    albedo = mix(albedo, vec3(0.95), crack * 0.6);
    albedo += 0.12 * smoothstep(0.1, 0.02, edge);
    rough = 0.08;
  } else if (m == 5) {
    metal = 0.85;
    rough = 0.28;
    albedo *= 0.9 + 0.2 * noise(vLocal * vec3(2.0, 40.0, 2.0));
  } else if (m == 6) {
    rough = 0.6;
    albedo *= 0.7 + 0.5 * step(0.5, fract(atan(vLocal.z, vLocal.x) * 3.5));
  } else if (m == 7) {
    // A powder crate: a pale band with a burst painted on it, and dark corner straps.
    float band = step(abs(face.y), size.y * 0.42);
    float a = atan(face.y, face.x);
    float star = step(length(face), size.x * (0.26 + 0.11 * step(0.5, fract(a * 1.2732))));
    albedo = mix(albedo, vec3(0.83, 0.68, 0.34), band);
    albedo = mix(albedo, vec3(0.05, 0.03, 0.03), star);
    albedo = mix(albedo, vec3(0.09, 0.07, 0.06), step(edge, 0.07));
    glow = vGlow * (0.6 + 0.6 * sin(uEye.w * 40.0));
    rough = 0.5;
  } else if (m == 8) {
    albedo *= 0.9 + 0.2 * noise(vLocal * 7.0);
    rough = 0.35;
  } else if (m == 9) {
    float panel = smoothstep(0.012, 0.0, abs(edge - 0.07));
    albedo *= 1.0 - 0.55 * panel;
    metal = 0.45;
    rough = 0.3;
  } else if (m == 10) {
    albedo *= 0.9 + 0.2 * noise(vLocal * 9.0);
    rough = 0.4;
  } else if (m == 11) {
    // The scales of an acorn cap, and the strands of a rope.
    vec2 g = vec2(atan(vLocal.z, vLocal.x) * 5.0, vLocal.y * 17.0);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 c = fract(g) - 0.5;
    albedo *= 0.65 + 0.7 * smoothstep(0.62, 0.1, length(c + vec2(0.0, 0.15)));
    rough = 0.8;
  } else if (m == 23) {
    albedo *= 0.55 + 0.9 * noise(vWorld * 3.2) ;
    rough = 0.95;
  } else if (m == 24) {
    float patches = noise(vWorld * 0.32) * 0.6 + noise(vWorld * 1.1) * 0.3 + noise(vWorld * 3.0) * 0.2;
    albedo *= 0.5 + 0.95 * patches;
    // Stripes of fields and darker woods.
    albedo = mix(albedo, albedo * vec3(1.6, 1.25, 0.6), step(0.62, noise(vec3(vWorld.x * 0.14, vWorld.y * 0.5, vWorld.z * 0.14) + 7.0)));
    rough = 1.0;
  } else if (m == 12) {
    vec2 g = vWorld.xz;
    float patches = noise(vec3(g * 0.23, 0.0)) * 0.6 + noise(vec3(g * 1.1, 3.0)) * 0.3 + noise(vec3(g * 6.0, 7.0)) * 0.25;
    albedo = mix(vec3(0.05, 0.12, 0.03), vec3(0.2, 0.24, 0.055), patches);
    // A sandy lane under the fortress.
    float sand = smoothstep(8.5, 6.5, abs(g.y) + noise(vec3(g * 0.6, 1.0)) * 2.2) * smoothstep(27.0, 24.0, abs(g.x - 0.5) + noise(vec3(g * 0.8, 9.0)) * 2.0);
    albedo = mix(albedo, vec3(0.5, 0.33, 0.17) * (0.82 + 0.3 * noise(vec3(g * 4.0, 2.0))), sand);
    rough = 0.95;
  } else if (m == 20) {
    rough = 0.15;
    glow = vGlow * 0.7;
  } else if (m == 22) {
    rough = 0.8;
  }

  float shade = shadowAt(vWorld, n);
  float sun = max(dot(n, LIGHT), 0.0) * shade;  // Contact darkening near the floor.
  float occlusion = m == 12 ? 1.0 : mix(0.62, 1.0, smoothstep(0.0, 1.4, vWorld.y));
  vec3 half_ = normalize(view + LIGHT);
  float gloss = mix(120.0, 6.0, rough);
  float spec = pow(max(dot(n, half_), 0.0), gloss) * (1.0 - rough) * 1.6 * shade;
  float fresnel = pow(1.0 - max(dot(n, view), 0.0), 5.0);
  vec3 bounce = environment(reflect(-view, n));
  vec3 lit = albedo * (SUN * sun + ambient(n) * 0.8 * occlusion) * (1.0 - metal * 0.7);
  lit += spec * SUN * mix(vec3(0.5), albedo * 2.0, metal);
  lit += bounce * mix(fresnel * (1.0 - rough) * 0.7, 0.55, metal) * mix(vec3(1.0), albedo * 1.8, metal);
  lit += vec3(1.0, 0.6, 0.35) * fresnel * 0.16 * (1.0 - rough * 0.5);

  if (m == 3) {
    float streak = smoothstep(0.08, 0.0, abs(fract((face.x + face.y) * 0.55) - 0.5) - 0.04);
    float rim = smoothstep(0.075, 0.02, edge);
    float alpha = clamp(0.2 + fresnel * 0.6 + rim * 0.55, 0.0, 0.9);
    vec3 glassy = vec3(0.35, 0.72, 0.82) * (0.35 + 0.5 * sun) + bounce * (0.25 + fresnel) + spec * SUN + streak * 0.18 + rim * vec3(0.5, 0.75, 0.8);
    color = vec4(haze(glassy, vWorld) * alpha + bounce * 0.12, alpha);
    return;
  }
  if (m == 4) lit += vec3(0.14, 0.3, 0.45) * (0.5 + 0.5 * fresnel);
  if (m == 8 || m == 10) lit += albedo * pow(1.0 - max(dot(n, view), 0.0), 2.0) * 0.5;
  if (m == 21) lit = vColor * (1.0 + vGlow * 1.6);
  else lit += vColor * glow;
  color = vec4(haze(lit, vWorld), length(vWorld - uEye.xyz));
}
