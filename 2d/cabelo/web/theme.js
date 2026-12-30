// Hair: a warm salon with a round mirror.
const TOOLS = ['Pente', 'Tesoura', 'Secador'];
const REQUESTS = [
  ['“Quero curto e liso.”', 'Corte com a tesoura e alise com o pente.'],
  ['“Quero bem volumoso.”', 'Levante os fios com o secador.'],
  ['“Quero colorido e repicado.”', 'Troque a cor e corte as pontas.'],
  ['Salão livre', 'Faça o penteado que quiser.'],
];
// eslint-disable-next-line no-unused-vars
const THEME = {
  title: 'Cabelo 2D',
  // The painted character: behind hair, face and roots, body, front hair.
  scene: () => ({
    layers: paintCharacter(),
    pose: (hud) => ({
      head: [hud[5], hud[6], hud[7]],
      body: [hud[8], hud[9], 0],
      back: hud[10],
      faces: [hud[11] > 0 ? 'closed' : 'open', `cap${hud[16]}`],
    }),
  }),
  keys: { Space: 'B', Digit1: 'UP', Digit2: 'RIGHT', Digit3: 'DOWN', KeyC: 'LEFT', KeyX: 'X', KeyR: 'Y', KeyN: 'BACK' },
  axes: { lx: [['ArrowLeft'], ['ArrowRight']], ly: [['ArrowDown'], ['ArrowUp']], rx: [['KeyA'], ['KeyD']], ry: [['KeyS'], ['KeyW']], rt: [[], ['KeyF']], lt: [[], []] },
  hints: [
    'Segure o botão e penteie · 1 pente, 2 tesoura, 3 secador · botão direito corta · A/D inclina a cabeça · Espaço sacode · C muda a cor · R recomeça',
    'Analógico esquerdo move · A usa · X troca a ferramenta · RT secador · analógico direito mexe a cabeça · B sacode · ← cor · Y recomeça',
    'Arraste para pentear ou cortar · use os botões',
  ],
  stats: (hud) => `${hud[0].toFixed(0)} fios · ${hud[1].toFixed(0)} segmentos`,
  frame(hud, { sound, input }) {
    document.querySelectorAll('#tools [data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.tool) === hud[2])));
    const using = hud[3] > 0;
    const request = hud[12];
    const done = hud[15] > 0;
    document.querySelector('#order b').textContent = done ? 'Cliente feliz! ★' : REQUESTS[Math.min(request, 3)][0];
    document.querySelector('#order small').textContent = done ? 'Vem o próximo cliente…' : REQUESTS[Math.min(request, 3)][1];
    document.querySelector('#order i').style.width = `${Math.round((done ? 1 : hud[13]) * 100)}%`;
    document.querySelector('#order span').textContent = '★'.repeat(hud[14]) + '☆'.repeat(Math.max(0, 3 - hud[14]));
    if (hud[14] > (THEME.stars ?? 0)) { [523, 659, 784].forEach((f, i) => setTimeout(() => sound.blip(f, 0.25, 0.25), i * 130)); }
    THEME.stars = hud[14];
    sound.loop('dryer', { type: 'noise', freq: 900, q: 0.5, volume: using && hud[2] === 2 ? 0.16 : 0 });
    sound.loop('motor', { type: 'sawtooth', freq: 110, volume: using && hud[2] === 2 ? 0.03 : 0 });
    if (hud[4] > (THEME.cuts ?? 0)) { sound.play([5, 1, 0, 0]); input.rumble(0.3, 50); }
    THEME.cuts = hud[4];
    void TOOLS;
  },
  background: `
vec3 background() {
  vec2 wall = layer(0.7);
  float stripe = step(0.5, fract(wall.x * 0.45));
  vec3 c = mix(vec3(0.98, 0.83, 0.74), vec3(0.96, 0.78, 0.7), stripe);
  c *= 1.0 + 0.05 * (fbm(wall * 3.0) - 0.5);
  vec2 m = wall - vec2(0.6, 6.2); float r = length(m);
  if (r < 4.5) {
    c = mix(vec3(0.74, 0.88, 0.9), vec3(0.93, 0.97, 0.96), smoothstep(-3.0, 4.0, m.y + m.x * 0.4));
    c += 0.1 * smoothstep(0.35, 0.0, abs(m.x + m.y - 1.6)) + 0.07 * smoothstep(0.16, 0.0, abs(m.x + m.y - 2.6));
  }
  float frame_ = smoothstep(0.02, 0.0, abs(r - 4.62) - 0.14);
  c = mix(c, vec3(0.86, 0.64, 0.32) * (0.85 + 0.35 * noise(vec2(atan(m.y, m.x) * 30.0, r * 8.0))), frame_);
  for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; float d = length(m - vec2(cos(a), sin(a)) * 4.62); c += vec3(1.0, 0.9, 0.6) * (smoothstep(0.1, 0.06, d) * 0.7 + exp(-d * 6.0) * 0.25); }
  if (wall.y < 0.8) c = vec3(0.5, 0.34, 0.3) * (0.9 + 0.2 * noise(wall * vec2(2.0, 14.0)));
  c *= 1.0 - 0.18 * smoothstep(0.6, 1.15, length(vUv - 0.5));
  return c;
}`,
};
