// Demolition: a golden late afternoon over a city.
// eslint-disable-next-line no-unused-vars
const THEME = {
  title: 'Demolição 2D',
  keys: { KeyN: 'BACK', KeyQ: 'LB', KeyE: 'RB', KeyZ: 'LB', KeyX: 'RB', Space: 'X' },
  axes: { rt: [[], ['KeyL']], lt: [[], ['KeyJ']] , rx: [['KeyJ'], ['KeyL']], ry: [['ArrowDown'], ['ArrowUp']] },
  hints: [
    'Arraste o mouse: a lança segue · A/D dirigir · W/S lança · J/L estender · ↑↓ cabo (ou roda) · Espaço soltar a bola · Q/E zoom · R recomeçar · N nova cidade',
    'Analógico esquerdo dirigir e lança · direito estender e cabo · A soltar a bola · LB/RB zoom · Y recomeçar · View nova cidade · Menu pausa',
    'Arraste na tela: a lança segue o dedo · botões para dirigir e soltar a bola',
  ],
  stats: (hud) => `${hud[0].toFixed(0)} peças · ${hud[1].toFixed(0)} em movimento`,
  frame(hud, { sound, input, events }) {
    document.querySelector('#score').textContent = `${hud[2].toFixed(0)}%`;
    document.querySelector('#bar').style.scale = `${Math.min(1, hud[2] / 100)} 1`;
    const card = document.querySelector('#card');
    if (card.hidden === (hud[9] > 0)) {
      card.hidden = !(hud[9] > 0);
      if (!card.hidden) {
        document.querySelector('#summary').textContent = `Cidade ${hud[12]} no chão em ${Math.round(hud[10])} s, com ${hud[11]} ${hud[11] === 1 ? 'golpe' : 'golpes'}.`;
        [392, 523, 659, 784].forEach((f, n) => setTimeout(() => sound.blip(f, 0.3, 0.35), n * 140));
      }
    }
    const moving = Math.abs(hud[6]) / 6;
    sound.loop('engine', { type: 'sawtooth', freq: 42 + moving * 40, volume: 0.035 + moving * 0.04 });
    sound.loop('wind', { type: 'noise', freq: 250 + hud[7] * 40, q: 1.5, volume: Math.min(0.12, hud[7] * 0.006) });
    for (let i = 0; i < events.length; i += 4) if (events[i] === 3) input.rumble(1, 350); else if (events[i] === 1 && events[i + 1] > 14) input.rumble(0.45, 90);
  },
  background: `
float skyline(vec2 p, float cell, float low, float high, out vec2 win) {
  float i = floor(p.x / cell); float h = mix(low, high, hash(vec2(i, cell)));
  float x = fract(p.x / cell);
  win = vec2(p.x * 1.5, p.y * 1.1);
  float roof = step(0.06, x) * step(x, 0.94) * step(p.y, h);
  roof = max(roof, step(abs(x - 0.5), 0.012) * step(p.y, h + 3.0) * step(0.6, hash(vec2(i, 3.0))));
  return roof;
}
vec3 background() {
  vec2 far = layer(0.12), mid = layer(0.3), near = layer(0.55);
  float t = clamp((far.y + 4.0) / 44.0, 0.0, 1.0);
  vec3 sky = mix(vec3(1.0, 0.72, 0.46), vec3(0.93, 0.48, 0.47), smoothstep(0.0, 0.35, t));
  sky = mix(sky, vec3(0.24, 0.23, 0.46), smoothstep(0.3, 0.95, t));
  vec2 sun = (vUv - vec2(0.72, 0.6)) * vec2(uCam.w, 1.0);
  sky += vec3(1.0, 0.8, 0.45) * (smoothstep(0.075, 0.068, length(sun)) * 0.75 + exp(-length(sun) * 4.5) * 0.45);
  float cloud = smoothstep(0.52, 0.85, fbm(vec2(far.x * 0.035 + uTime * 0.008, far.y * 0.13)));
  sky = mix(sky, vec3(1.0, 0.76, 0.62), cloud * 0.55 * smoothstep(0.05, 0.4, t));
  vec2 w;
  vec3 c = sky;
  if (skyline(far + vec2(0.0, 2.0), 5.0, 5.0, 17.0, w) > 0.5) c = mix(vec3(0.62, 0.38, 0.52), sky, 0.45);
  if (skyline(mid + vec2(31.0, 1.5), 6.5, 3.0, 13.0, w) > 0.5) {
    c = mix(vec3(0.34, 0.22, 0.4), sky, 0.22);
    vec2 f = fract(w); float lit = step(0.72, hash(floor(w) + 5.0));
    c += vec3(1.0, 0.75, 0.35) * lit * step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.75) * 0.35;
  }
  // Trees and a fence line just behind the site.
  float bush = 1.4 + 1.6 * fbm(vec2(near.x * 0.4, 2.0));
  if (near.y < bush) c = mix(vec3(0.16, 0.15, 0.24), sky, 0.14) * (0.9 + 0.25 * noise(near * 3.0));
  if (near.y < 0.9) c = vec3(0.2, 0.15, 0.2) * (0.8 + 0.3 * step(0.12, fract(near.x * 0.8)));
  c *= 1.0 - 0.22 * smoothstep(0.55, 1.1, length(vUv - 0.5));
  return c;
}`,
};
