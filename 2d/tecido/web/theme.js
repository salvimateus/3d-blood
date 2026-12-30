// Cloth: a windy festival rooftop at dusk.
// eslint-disable-next-line no-unused-vars
const THEME = {
  title: 'Tecido 2D',
  keys: { Space: 'A', KeyF: 'DOWN', KeyG: 'RIGHT', KeyX: 'X', Digit1: 'LB', Digit2: 'RB', Digit0: 'LEFT', KeyR: 'Y' },
  axes: { lx: [['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']], ly: [['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']], rx: [[], []], ry: [[], []], lt: [[], ['KeyQ']], rt: [[], ['KeyE']] },
  hints: [
    'Arraste os panos · botão direito corta (ou X liga a tesoura) · F solta um pano longo · G solta um peso · Q/E ou roda: vento · R recomeçar',
    'Analógico move · A agarra · B corta · ↓ solta um pano · → solta um peso · LT/RT vento · Y recomeçar',
    'Arraste os panos · use os botões para cortar, soltar panos e mudar o vento',
  ],
  stats: (hud) => `${hud[0].toFixed(0)} partículas · ${hud[1].toFixed(0)} segmentos · vento ${hud[4].toFixed(0)} m/s`,
  frame(hud, { sound, input, events }) {
    const cut = document.querySelector('#cut');
    cut.setAttribute('aria-pressed', String(hud[5] > 0));
    sound.loop('wind', { type: 'noise', freq: 220 + Math.abs(hud[4]) * 35, q: 0.9, volume: 0.015 + Math.abs(hud[4]) * 0.004 });
    for (let i = 0; i < events.length; i += 4) {
      if (events[i] === 5) { sound.play([5, 1, events[i + 2], 0]); input.rumble(0.4, 60); }
      if (events[i] === 6) sound.blip(430, 0.14, 0.08, 'sine');
      if (events[i] === 7) { sound.blip(200, 0.25, 0.18, 'sine'); input.rumble(0.25, 80); }
    }
  },
  background: `
vec3 background() {
  vec2 far = layer(0.1), mid = layer(0.3);
  float t = clamp((far.y + 1.0) / 24.0, 0.0, 1.0);
  vec3 c = mix(vec3(1.0, 0.66, 0.42), vec3(0.78, 0.35, 0.5), smoothstep(0.0, 0.32, t));
  c = mix(c, vec3(0.13, 0.11, 0.3), smoothstep(0.28, 0.85, t));
  vec2 g = floor(vUv * vec2(uCam.w, 1.0) * 90.0);
  float star = step(0.985, hash(g)) * smoothstep(0.55, 0.85, vUv.y) * smoothstep(0.3, 0.05, length(fract(vUv * vec2(uCam.w, 1.0) * 90.0) - 0.5));
  c += star * (0.5 + 0.5 * sin(uTime * 2.0 + hash(g + 3.0) * 20.0)) * 0.8;
  vec2 moon = (vUv - vec2(0.83, 0.82)) * vec2(uCam.w, 1.0);
  c += vec3(0.95, 0.93, 0.82) * smoothstep(0.052, 0.046, length(moon)) * (0.85 + 0.15 * noise(moon * 60.0)) + vec3(0.5, 0.5, 0.7) * exp(-length(moon) * 9.0) * 0.4;
  float cloud = smoothstep(0.55, 0.85, fbm(vec2(far.x * 0.05 + uTime * 0.02, far.y * 0.22)));
  c = mix(c, vec3(0.93, 0.55, 0.55), cloud * 0.45 * smoothstep(0.05, 0.25, t) * (1.0 - smoothstep(0.55, 0.8, t)));
  float cell = floor(far.x / 3.2); float h = 2.0 + 5.0 * hash(vec2(cell, 3.0));
  if (far.y < h) { c = mix(vec3(0.3, 0.18, 0.36), c, 0.35); vec2 w = fract(far * vec2(1.4, 1.1)); c += vec3(1.0, 0.72, 0.3) * step(0.78, hash(floor(far * vec2(1.4, 1.1)))) * step(0.3, w.x) * step(w.x, 0.72) * step(0.3, w.y) * step(w.y, 0.7) * 0.4; }
  float dome = 1.2 + 2.6 * max(0.0, 1.0 - abs(mid.x + 9.0) / 4.0) + 1.6 * step(abs(fract(mid.x / 7.0) - 0.5), 0.22);
  if (mid.y < dome) c = mix(vec3(0.19, 0.11, 0.24), c, 0.18);
  // Strings of little lamps across the sky.
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 p = layer(0.6 + fk * 0.1);
    float span = 11.0; float u = fract((p.x + fk * 4.0) / span);
    float y = 14.2 - fk * 3.4 - 1.6 * (1.0 - pow(u * 2.0 - 1.0, 2.0));
    c = mix(c, vec3(0.12, 0.08, 0.16), smoothstep(0.05, 0.02, abs(p.y - y)) * 0.7);
    float lamp = floor((p.x + fk * 4.0) * 1.1);
    float lu = fract(lamp / 1.1 / span);
    vec2 at = vec2((lamp + 0.5) / 1.1 - fk * 4.0, 14.2 - fk * 3.4 - 1.6 * (1.0 - pow(lu * 2.0 - 1.0, 2.0)) - 0.18);
    float d = length(p - at);
    vec3 tone = 0.6 + 0.4 * cos(vec3(0.0, 2.1, 4.2) + lamp * 2.4);
    c += tone * (smoothstep(0.14, 0.09, d) * 0.8 + exp(-d * 4.0) * 0.28);
  }
  c *= 1.0 - 0.2 * smoothstep(0.6, 1.15, length(vUv - 0.5));
  return c;
}`,
};
