//#include common
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in vec3 vRest;
flat in int vMaterial;
in float vShell;
uniform int uGhost;  // 0 solid, 1 the world behind the inside view, 2 the bodies as light
out vec4 color;

void main() {
  int m = vMaterial;
  vec3 n = normalize(vNormal);
  vec3 view = normalize(uEye.xyz - vWorld);
  if (!gl_FrontFacing && vShell == 0.0) n = -n;
  vec3 albedo = vColor;
  float rough = 0.75;
  float metal = 0.0;
  float glow = 0.0;
  float hair = 1.0;
  bool body = m < 10;
  if (uGhost == 1 && body) discard;
  if (uGhost == 2) {
    if (!body) discard;
    float edge = pow(1.0 - abs(dot(n, view)), 2.0);
    float scan = 0.8 + 0.2 * step(0.5, fract(vWorld.y * 45.0 - uEye.w * 0.8));
    color = vec4(vec3(0.12, 0.42, 0.85) * (0.035 + edge * 0.5) * scan, 1.0);
    return;
  }

  if (vShell > 0.0) {
    float density = m == 5 ? 150.0 : 170.0;
    vec3 cell = vRest * density;
    // Fur hangs in locks: the cells are long along the body.
    if (m == 3) cell.x *= 0.45;
    float strand = hash(floor(cell));
    if (strand < vShell * 0.92 + 0.04 || length(fract(cell) - 0.5) > 0.78 - vShell * 0.35) discard;
    hair = 0.45 + 1.0 * vShell;
  }

  if (m == 0) {
    metal = 0.8;
    rough = 0.35;
  } else if (m == 1) {
    // Painted plates with seams and scratches.
    float wear = noise(vRest * 23.0);
    albedo *= 0.88 + 0.2 * noise(vRest * 7.0);
    albedo = mix(albedo, vec3(0.25, 0.22, 0.2), step(0.83, wear) * step(0.55, noise(vRest * 61.0)));
    float seam = smoothstep(0.004, 0.0, abs(fract(vRest.y * 6.0 + 0.5) - 0.5) / 6.0);
    albedo *= 1.0 - 0.5 * seam;
    rough = 0.38;
  } else if (m == 2) {
    glow = 1.0;
  } else if (m == 3) {
    albedo *= (0.75 + 0.5 * noise(vRest * vec3(14.0, 30.0, 30.0))) * hair;
    rough = 0.9;
  } else if (m == 4) {
    albedo *= 0.8 + 0.3 * sin(vRest.x * 190.0) + 0.2 * noise(vRest * 40.0);
    rough = 0.45;
  } else if (m == 5) {
    albedo *= (0.6 + 0.8 * noise(vRest * 26.0)) * hair;
    if (vShell > 0.7) albedo = mix(albedo, vec3(0.3, 0.17, 0.09), 0.5);
    rough = 0.85;
  } else if (m == 6) {
    rough = 0.05;
  } else if (m == 7) {
    // A shell that changes colour with the angle.
    float a = 1.0 - max(dot(n, view), 0.0);
    albedo = mix(albedo, albedo.gbr * 0.8 + vec3(0.08, 0.02, 0.18), a * 0.85);
    float line = smoothstep(0.004, 0.0, abs(vRest.z)) * step(vRest.x, 0.05);
    albedo *= 1.0 - 0.7 * line;
    albedo *= 0.9 + 0.2 * step(0.55, noise(vRest * 90.0));
    metal = 0.55;
    rough = 0.16;
  } else if (m == 8) {
    float bark = noise(vRest * vec3(12.0, 40.0, 40.0));
    albedo *= 0.7 + 0.6 * bark;
    float vein = smoothstep(0.03, 0.0, abs(noise(vRest * 4.3) - 0.5));
    glow = 0.0;
    albedo = mix(albedo, vec3(0.1, 0.9, 0.75), vein * 0.35);
    rough = 0.85;
  } else if (m == 9) {
    rough = 0.6;
    albedo *= 0.9 + 0.2 * noise(vRest * 30.0);
  } else if (m == 10) {
    albedo *= 0.7 + 0.6 * step(0.5, fract((vWorld.x + vWorld.y * 3.0 + vWorld.z) * 22.0));
  } else if (m == 11) {
    albedo *= 0.75 + 0.35 * noise(vec3(vWorld.x * 30.0, vWorld.y * 8.0, vWorld.z * 3.0)) + 0.15 * noise(vWorld * 40.0);
  } else if (m == 12) {
    vec3 flatFace = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(flatFace, view) < 0.0) flatFace = -flatFace;
    n = flatFace;
    albedo *= 0.75 + 0.4 * noise(vWorld * 9.0) + 0.15 * step(0.75, noise(vWorld * 31.0));
    albedo *= 1.0 - 0.35 * smoothstep(0.04, 0.0, abs(noise(vWorld * 7.0) - 0.5));
    rough = 0.85;
  } else if (m == 13) {
    rough = 0.9;
    albedo *= 1.1;
  } else if (m == 14) {
    albedo *= 0.9 + 0.2 * noise(vWorld * 18.0);
  } else if (m >= 20) {
    // The ground: grain, pebbles and cracks over the colour of the mesh.
    int g = m - 20;
    if (g == 1 || g == 3 || g == 4) {
      // Rock keeps its flat faces, and shows its layers.
      vec3 flatFace = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      if (dot(flatFace, view) < 0.0) flatFace = -flatFace;
      n = normalize(mix(n, flatFace, 0.75));
      float level = vWorld.y * 7.0 + noise(vWorld * 1.7) * 2.2;
      float layer = noise(vec3(floor(level) * 3.7, 1.0, 2.0));
      albedo *= 0.72 + 0.56 * layer;
      albedo *= 1.0 - 0.3 * smoothstep(0.14, 0.0, fract(level));
    }
    float grain = noise(vWorld * 34.0);
    float patches = noise(vWorld * 3.1) * 0.6 + noise(vWorld * 9.0) * 0.4;
    albedo *= 0.78 + 0.36 * patches + 0.18 * grain;
    if (g == 1 || g == 3 || g == 4) {
      float crack = smoothstep(0.03, 0.0, abs(noise(vWorld * vec3(2.6, 4.0, 2.6) + noise(vWorld * 9.0) * 0.7) - 0.5));
      albedo *= 1.0 - 0.22 * crack * step(0.45, noise(vWorld * 1.3));
      albedo *= 0.8 + 0.4 * noise(vWorld * 14.0);
    }
    if (g == 0) albedo *= 0.95 + 0.1 * sin(vWorld.x * 26.0 + noise(vWorld * 2.0) * 9.0);
    if (g == 2) albedo *= 0.6 + 0.8 * noise(vec3(vWorld.x * 4.0, vWorld.y * 40.0, vWorld.z * 40.0));
    // Wet stones by the stream.
    float wet = smoothstep(-0.18, -0.32, vWorld.y);
    albedo *= 1.0 - 0.45 * wet;
    rough = mix(0.92, 0.3, wet);
  }

  float shade = shadowAt(vWorld, n);
  float sun = max(dot(n, LIGHT), 0.0) * shade;
  vec3 half_ = normalize(view + LIGHT);
  float spec = pow(max(dot(n, half_), 0.0), mix(160.0, 5.0, rough)) * (1.0 - rough) * 2.0 * shade;
  float fresnel = pow(1.0 - max(dot(n, view), 0.0), 5.0);
  vec3 bounce = environment(reflect(-view, n));
  // The cave darkens under its roof.
  float cave = 1.0 - 0.45 * smoothstep(14.5, 18.0, vWorld.x) * smoothstep(4.2, 3.0, vWorld.y) * smoothstep(-0.5, -3.0, vWorld.z);
  vec3 lit = albedo * (SUN * sun + ambient(n) * 0.85 * cave) * (1.0 - metal * 0.65);
  lit += spec * SUN * mix(vec3(0.5), albedo * 2.0, metal);
  lit += bounce * mix(fresnel * (1.0 - rough) * 0.8, 0.5, metal) * mix(vec3(1.0), albedo * 2.0, metal);
  // A rim of warm light that draws the bodies out of the ground.
  if (body) lit += vec3(1.0, 0.62, 0.36) * pow(1.0 - max(dot(n, view), 0.0), 3.0) * 0.22 * (0.4 + 0.6 * max(n.y, 0.0));
  if (m == 6) lit = albedo * 0.3 + bounce * (0.06 + fresnel) + pow(max(dot(n, half_), 0.0), 220.0) * SUN * 2.0 + pow(max(dot(n, normalize(view + vec3(0.6, 0.5, -0.3))), 0.0), 120.0) * 0.5;
  if (glow > 0.0) lit = albedo * (1.6 + 0.2 * sin(uEye.w * 3.0));
  float d = length(vWorld - uEye.xyz);
  lit = mix(lit, vec3(0.75, 0.48, 0.36), 1.0 - exp(-max(d - 14.0, 0.0) * 0.012));
  // The inside view dims the world into a blue evening, so that the plan stands out.
  if (uGhost == 1) lit = mix(vec3(dot(lit, vec3(0.3, 0.6, 0.1))), lit, 0.25) * vec3(0.3, 0.36, 0.55);
  color = vec4(lit, 1.0);
}
