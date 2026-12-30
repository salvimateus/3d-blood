// Filmic curve (ACES fit), then the display transfer and a dither against banding.
vec3 display(vec3 c) {
  c *= u[9].w;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return pow(c, vec3(1.0 / 2.2)) + (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
}
