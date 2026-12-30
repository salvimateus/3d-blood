// Jelly playground: a sunny pastel kitchen.
// eslint-disable-next-line no-unused-vars
const THEME = {
  title: 'Gelatina 2D',
  keys: { Space: 'A', KeyF: 'X', KeyG: 'B', Digit1: 'LB', Digit2: 'RB', KeyC: 'BACK', KeyR: 'Y', KeyZ: 'DOWN', KeyX: 'UP', KeyH: 'RIGHT' },
  axes: { lx: [['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']], ly: [['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']], rx: [[], []], ry: [[], []], rt: [[], []], lt: [[], []] },
  hints: [
    'Arraste as geleias e jogue · botão direito prega e permite esticar · F nova geleia · H chuva de geleia · G bloco pesado · 1/2 mole ou firme · Z/X gravidade · C comparar · R recomeçar',
    'Analógico move · A agarra · RB prega (solta com B) · X nova geleia · → chuva · B bloco pesado · LB/RB mole ou firme · ↑↓ gravidade · View comparar · Y recomeçar',
    'Arraste as geleias · dois dedos esticam · use os botões',
  ],
  stats: (hud) => `${hud[0].toFixed(0)} partículas · ${hud[1].toFixed(0)} triângulos · ${hud[2].toFixed(0)} geleias`,
  frame(hud, { sound, input, events }) {
    const compare = hud[6] > 0;
    const labels = document.querySelector('#sides');
    if (labels.hidden === compare) labels.hidden = !compare;
    const button = document.querySelector('#compare');
    button.setAttribute('aria-pressed', String(compare));
    for (let i = 0; i < events.length; i += 4) {
      if (events[i] === 6) sound.blip(520, 0.18, 0.09, 'sine');
      if (events[i] === 7) { sound.blip(260, 0.3, 0.18, 'sine'); input.rumble(0.3 * events[i + 1], 90); }
      if (events[i] === 4 && events[i + 1] > 8) input.rumble(Math.min(1, events[i + 1] / 20), 80);
    }
  },
  background: `
vec3 background() {
  vec2 wall = layer(0.55);
  float t = clamp(wall.y / 16.0, 0.0, 1.0);
  vec3 c = mix(vec3(0.98, 0.86, 0.72), vec3(0.99, 0.93, 0.83), t);
  vec2 tile = wall / 1.6; vec2 f = fract(tile); vec2 id = floor(tile);
  float grout = max(step(f.x, 0.035), step(f.y, 0.035));
  if (wall.y < 6.4) { vec3 base = mix(vec3(0.62, 0.84, 0.82), vec3(0.95, 0.97, 0.94), step(0.5, hash(id))); c = base * (0.93 + 0.12 * f.y) + 0.08 * smoothstep(0.35, 0.0, length(f - vec2(0.3, 0.72))); c = mix(c, vec3(0.97, 0.95, 0.9), grout); }
  c = mix(c, vec3(0.86, 0.62, 0.45), smoothstep(0.12, 0.0, abs(wall.y - 6.4)));
  vec2 win = (wall - vec2(0.0, 10.6)) / vec2(5.2, 3.3);
  float inside = step(max(abs(win.x), abs(win.y)), 1.0);
  if (inside > 0.5) {
    vec3 sky = mix(vec3(0.82, 0.93, 0.98), vec3(0.5, 0.76, 0.96), clamp(win.y * 0.5 + 0.5, 0.0, 1.0));
    float cloud = smoothstep(0.55, 0.8, fbm(wall * vec2(0.3, 0.5) + vec2(uTime * 0.03, 0.0)));
    sky = mix(sky, vec3(1.0), cloud * 0.8);
    float hill = -0.45 + 0.25 * sin(win.x * 2.3) + 0.12 * noise(vec2(win.x * 5.0, 1.0));
    if (win.y < hill) sky = vec3(0.55, 0.76, 0.45) * (0.9 + 0.2 * noise(wall * 3.0));
    float bars = step(abs(win.x), 0.02) + step(abs(win.y - 0.05), 0.03);
    c = mix(sky, vec3(0.98, 0.95, 0.9), clamp(bars, 0.0, 1.0));
  }
  float frame_ = step(max(abs(win.x), abs(win.y) * 1.02), 1.07) - inside;
  c = mix(c, vec3(0.93, 0.74, 0.52), clamp(frame_, 0.0, 1.0));
  float light = smoothstep(0.0, 1.0, 1.0 - abs((wall.x + wall.y * 0.9 - 9.0) / 4.0));
  c += vec3(0.1, 0.08, 0.02) * light;
  c *= 1.0 - 0.2 * smoothstep(0.55, 1.15, length(vUv - 0.5));
  return c;
}`,
};
