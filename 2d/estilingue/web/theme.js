// Slingshot: a bright morning in a green valley under a monster castle.
const SHOTS = ['Pitaco: aperte no voo para acelerar', 'Bigorna: aperte no voo para cair a pique', 'Vagem: aperte no voo para virar três', 'Pavio: aperte para explodir', 'Geleca: gruda; aperte para saltar', 'Faísca: aperte para a onda de choque'];
const STAGES = ['Lição: madeira e vidro', 'Lição: geleia e correntes', 'Castelo dos monstros', 'Modo livre'];

// eslint-disable-next-line no-unused-vars
const THEME = {
  title: 'Estilingue Monstro 2D',
  level: 2,
  keys: { KeyX: 'X', Tab: 'BACK', KeyN: 'BACK', KeyQ: 'LB', KeyE: 'RB' },
  axes: { lx: [['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']], ly: [['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']], rx: [[], []], ry: [[], []], rt: [[], []], lt: [[], []] },
  hints: [
    'Arraste para trás e solte · clique de novo no voo: habilidade · X troca o monstro · R recomeça · N próxima fase · roda: zoom',
    'Puxe o analógico para trás e solte (ou RT) · A: habilidade · X troca · Y recomeça · View próxima fase · B cancela',
    'Arraste para trás e solte · toque no voo: habilidade',
  ],
  stats: (hud) => `${hud[8].toFixed(0)} blocos · ${hud[10].toFixed(0)} partículas · ${hud[9].toFixed(0)} em movimento`,
  frame(hud, { sound, input, events }) {
    const set = (id, text) => { const el = document.querySelector(id); if (el.textContent !== text) el.textContent = text; };
    set('#stage', STAGES[hud[0]]);
    set('#targets', `${hud[5] - hud[4]}/${hud[5]}`);
    set('#score', `${Math.round(hud[6]).toLocaleString('pt-BR')}`);
    set('#shot', hud[3] < 0 ? 'Sem monstros' : `${SHOTS[hud[3]]}${hud[2] >= 0 ? ` · restam ${hud[2]}` : ' · infinitos'}`);
    const card = document.querySelector('#card');
    const over = hud[1] >= 2;
    card.hidden = !over;
    if (over) {
      set('#card-title', hud[1] === 2 ? 'Castelo vencido!' : 'Os monstros riram...');
      set('#stars', hud[1] === 2 ? '★'.repeat(hud[7]) + '☆'.repeat(3 - hud[7]) : '☆☆☆');
    }
    for (let i = 0; i < events.length; i += 4) {
      const [kind, strength] = [events[i], events[i + 1]];
      if (kind === 6) { sound.blip(180 + strength * 260, 0.35, 0.22, 'sawtooth'); input.rumble(0.5 * strength, 120); }
      if (kind === 7) { sound.blip(880, 0.3, 0.14); sound.blip(1320, 0.2, 0.2); }
      if (kind === 8) sound.blip(520, 0.3, 0.18, 'square');
      if (kind === 9) [523, 659, 784, 1046].forEach((f, n) => setTimeout(() => sound.blip(f, 0.3, 0.3), n * 130));
      if (kind === 10) [330, 262, 196].forEach((f, n) => setTimeout(() => sound.blip(f, 0.25, 0.35), n * 220));
      if (kind === 3) input.rumble(1, 320);
    }
  },
  background: `
float hill(float x, float base, float amp, float freq) { return base + amp * (noise(vec2(x * freq, base)) - 0.5) * 2.0 + amp * 0.35 * (noise(vec2(x * freq * 3.1, 9.0)) - 0.5); }
vec3 background() {
  vec2 far = layer(0.1), mid = layer(0.25), near = layer(0.5);
  float t = clamp((far.y + 2.0) / 30.0, 0.0, 1.0);
  vec3 sky = mix(vec3(0.85, 0.95, 0.92), vec3(0.45, 0.72, 0.93), smoothstep(0.0, 0.45, t));
  sky = mix(sky, vec3(0.2, 0.4, 0.74), smoothstep(0.4, 1.0, t));
  vec2 sun = (vUv - vec2(0.2, 0.8)) * vec2(uCam.w, 1.0);
  sky += vec3(1.0, 0.92, 0.66) * (smoothstep(0.06, 0.052, length(sun)) * 0.8 + exp(-length(sun) * 5.0) * 0.35);
  float cloud = smoothstep(0.55, 0.8, fbm(vec2(far.x * 0.06 + uTime * 0.012, far.y * 0.17)));
  cloud *= smoothstep(5.0, 11.0, far.y);
  vec3 c = mix(sky, vec3(1.0, 0.98, 0.95) - 0.12 * smoothstep(0.55, 0.9, fbm(vec2(far.x * 0.06 + uTime * 0.012, far.y * 0.17 + 0.35))), cloud * 0.92);
  float peak = hill(far.x, 8.0, 7.0, 0.07);
  if (far.y < peak) { c = mix(vec3(0.42, 0.55, 0.74), sky, 0.45); c = mix(c, mix(vec3(0.95, 0.97, 1.0), sky, 0.25), smoothstep(-0.15, 0.15, far.y - max(peak - 1.6 - noise(far * 1.3), 9.6 - 0.8 * noise(far * 1.9)))); }
  float h1 = hill(mid.x + 40.0, 5.0, 3.0, 0.09);
  float tree = h1 + max(0.0, 0.9 - abs(fract(mid.x * 0.9) - 0.5) * 2.6) * step(0.45, hash(vec2(floor(mid.x * 0.9), 2.0))) * 1.4;
  if (mid.y < tree) c = mix(vec3(0.18, 0.42, 0.42), sky, 0.32) * (0.92 + 0.14 * noise(mid * 2.0));
  float h2 = hill(near.x + 11.0, 2.6, 1.6, 0.13);
  if (near.y < h2) { c = mix(vec3(0.33, 0.62, 0.32), sky, 0.14) * (0.86 + 0.28 * fbm(near * 0.9)); c += vec3(0.12, 0.12, 0.0) * smoothstep(h2 - 0.5, h2, near.y); }
  c *= 1.0 - 0.18 * smoothstep(0.6, 1.15, length(vUv - 0.5));
  return c;
}`,
};
