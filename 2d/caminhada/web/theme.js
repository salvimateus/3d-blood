// Walkers: a ravine at dawn.
const NAMES = ['Viajante', 'Lobo', 'Aranha', 'Besouro'];
const sliders = () => [...document.querySelectorAll('#editor input')];
// eslint-disable-next-line no-unused-vars
const THEME = {
  title: 'Caminhada procedural',
  keys: { Space: 'A', KeyG: 'B', KeyF: 'X', KeyE: 'RB', KeyQ: 'LB', KeyV: 'BACK', KeyR: 'Y', Digit1: 'UP', Digit2: 'RIGHT', Digit3: 'DOWN', Digit4: 'LEFT' },
  axes: { lx: [['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']], ly: [['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']], rx: [[], []], ry: [[], []], rt: [[], ['ShiftLeft', 'ShiftRight']], lt: [[], []] },
  hints: [
    'A/D andar · Shift correr · Espaço pular · mouse empurra · G/F bloco · E cava · Q fio · V ver por dentro',
    'Analógico esquerdo anda · RT corre · A pula · B joga bloco · X põe bloco · RB cava · LB fio · View ver por dentro · direcional troca o personagem · Y recomeça',
    'Botões para andar e pular · toque e arraste para empurrar',
  ],
  atlas: () => makeAtlas(),
  // The editor sends its four values with the input of each frame.
  input(record) {
    const s = sliders();
    for (let i = 0; i < 4; i++) record[20 + i] = Number(s[i].value);
  },
  stats: (hud) => `${NAMES[hud[0]]} · ${hud[1].toFixed(0)}/${hud[2].toFixed(0)} pés no chão · ${hud[4].toFixed(1)} m/s · quedas ${hud[5].toFixed(0)}`,
  frame(hud, { sound, input }) {
    document.querySelectorAll('#who [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.kind) === hud[0])));
    document.querySelector('[data-btn="BACK"]').setAttribute('aria-pressed', String(hud[6] > 0));
    if (hud[0] !== THEME.kind) {
      THEME.kind = hud[0];
      const s = sliders();
      s[0].value = String([1, 2, 4, 3][hud[0]]);
      s[0].dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (hud[10] > (THEME.steps ?? 0)) sound.play([1, 2 + hud[4], 0, hud[0] === 0 ? 0 : 2]);
    THEME.steps = hud[10];
    if (hud[5] > (THEME.falls ?? 0)) { sound.play([4, 5, 0, 0]); input.rumble(0.8, 200); }
    THEME.falls = hud[5];
    document.querySelector('#won').hidden = !hud[7];
  },
  start() {
    for (const s of sliders()) s.addEventListener('input', () => { s.nextElementSibling.textContent = s.value; s.blur(); });
    document.querySelector('#editor button').addEventListener('click', (e) => { const box = document.querySelector('#editor'); box.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(box.classList.contains('open'))); });
  },
  background: `
vec3 background() {
  vec2 p = vUv;
  vec3 sky = mix(vec3(1.0, 0.72, 0.52), vec3(0.34, 0.36, 0.62), smoothstep(0.12, 0.98, p.y));
  sky = mix(sky, vec3(1.0, 0.86, 0.62), smoothstep(0.55, 0.0, p.y) * 0.5);
  vec2 sun = (p - vec2(0.72, 0.56)) * vec2(uCam.w, 1.0);
  sky += vec3(1.0, 0.78, 0.45) * (smoothstep(0.075, 0.068, length(sun)) * 0.85 + exp(-length(sun) * 4.5) * 0.35);
  vec3 c = sky;
  float cloud = smoothstep(0.55, 0.85, fbm(vec2(p.x * 3.0 + uCam.x * 0.02 + uTime * 0.008, p.y * 9.0)));
  c = mix(c, vec3(1.0, 0.82, 0.74), cloud * 0.45 * smoothstep(0.4, 0.75, p.y));
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    float depth = 0.12 + k * 0.17;
    vec2 q = layer(depth);
    float ridge = 3.6 - k * 0.95 + (fbm(vec2(q.x * (0.16 + 0.05 * k) + k * 7.0, k)) - 0.5) * (5.0 - k) + 0.7 * abs(noise(vec2(q.x * 0.9, k * 3.0)) - 0.5);
    float inside = smoothstep(0.02, -0.02, q.y - ridge);
    vec3 rock = mix(vec3(0.72, 0.52, 0.62), vec3(0.24, 0.17, 0.27), k / 3.0);
    rock *= 0.9 + 0.2 * fbm(vec2(q.x * 0.7, q.y * 3.2));
    rock += vec3(1.0, 0.62, 0.4) * smoothstep(0.35, 0.0, ridge - q.y) * 0.16;
    rock = mix(rock, sky, 0.46 - k * 0.12);
    c = mix(c, rock, inside);
    float mist = smoothstep(1.6, -0.4, q.y - ridge + 1.2) * inside;
    c = mix(c, vec3(1.0, 0.8, 0.68), mist * 0.16 * (1.0 - k * 0.2));
  }
  c *= 1.0 - 0.22 * smoothstep(0.55, 1.1, length(p - 0.5));
  return c;
}`,
};
