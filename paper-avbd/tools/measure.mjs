// Runs the measurements of the paper claims on the same WASM as the game.
// Usage: node tools/measure.mjs [scenes|stacks|time]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const module = new WebAssembly.Module(readFileSync(join(root, 'build/crane.wasm')));
const METHODS = ['AVBD', 'impulsos', 'VBD'];
const KIND = { column: 0, tower: 1, pile: 2, pendulum: 4, cards: 5, mail: 6, springs: 7 };
const OUT = 120;
const part = process.argv[2] ?? 'all';

// A fresh instance for each scene, so that one scene never sees the memory of another.
function lab(kind, size, method, iterations = 10) {
  const wasm = new WebAssembly.Instance(module, {}).exports;
  wasm.__wasm_call_ctors?.();
  const handle = wasm.crane_lab_new(KIND[kind], size, method, iterations);
  const out = wasm.blood_alloc(OUT * 4, 16) >>> 0;
  return (steps, action = 0) => {
    wasm.crane_lab_run(handle, steps, action, out, OUT);
    const v = Array.from(new Float32Array(wasm.memory.buffer, out, OUT));
    return { worstA: v[0], worstB: v[1], a: v[2], b: v[3], moved: v[4], top: v[5], contacts: v[6], bodies: v[7], residual: v.slice(8, 8 + iterations) };
  };
}

const table = (title, rows) => {
  console.log(`\n## ${title}`);
  console.table(rows);
};
const round = (x, d = 2) => +x.toFixed(d);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

function timed(run, batches, steps) {
  const samples = [];
  let last = null;
  for (let i = 0; i < batches; i++) {
    const began = performance.now();
    last = run(steps);
    samples.push((performance.now() - began) / steps);
  }
  return { ms: median(samples), last };
}

if (part === 'all' || part === 'scenes') {
  const rows = { pendulum: [], cards: [], mail: [], springs: [] };
  for (const method of [0, 2, 1]) {
    for (const iterations of [1, 5, 10, 100]) {
      const base = { método: METHODS[method], iterações: iterations };

      const pendulum = lab('pendulum', 0, method, iterations);
      const swing = timed(pendulum, 10, 60);
      rows.pendulum.push({ ...base, 'esticamento máx. (%)': round(swing.last.worstA), 'ms/passo': round(swing.ms, 3) });
      let worst = 0;
      const again = lab('pendulum', 0, method, iterations);
      for (let i = 0; i < 10; i++) worst = Math.max(worst, again(60).worstA);
      rows.pendulum.at(-1)['esticamento máx. (%)'] = round(worst);

      const cards = lab('cards', 0, method, iterations);
      const standing = cards(180);
      const hit = cards(240, 1);
      rows.cards.push({ ...base, 'cartas caídas antes das bolas (%)': round(standing.a, 0), 'cartas caídas 4 s depois (%)': round(hit.a, 0), 'bola mais distante em x (m)': round(hit.worstB) });

      const mail = lab('mail', 0, method, iterations);
      let low = 1e9;
      let gap = 0;
      let ms = [];
      let end = null;
      for (let i = 0; i < 30; i++) {
        const began = performance.now();
        end = mail(8);
        ms.push((performance.now() - began) / 8);
        low = Math.min(low, end.a);
        gap = Math.max(gap, end.worstB);
      }
      rows.mail.push({ ...base, 'bola: altura mínima (m)': round(low), 'bola: altura aos 4 s (m)': round(end.a), 'maior folga (cm)': round(gap, 1), 'ms/passo': round(median(ms), 3) });

      const springs = lab('springs', 0, method, iterations);
      const sag = springs(600);
      rows.springs.push({ ...base, 'flecha aos 10 s (cm)': round(sag.a), 'mola mais longa (%)': round(sag.b), 'flecha máx. (cm)': round(sag.worstA) });
    }
  }
  const reference = lab('springs', 0, 0, 1000)(900);
  table('Pêndulo: 50 corpos, bola 50.000 vezes mais pesada que um elo, solto a 31 graus, 10 s', rows.pendulum);
  table('Casa de cartas de 4 andares, 3 bolas rolando, 5 subpassos', rows.cards);
  table('Bola de 200 kg a 6 m/s numa malha de 169 placas de 0,2 kg', rows.mail);
  table(`Fileira de molas 1e4 e 1e8 (referência AVBD com 1000 iterações: flecha ${reference.a.toFixed(2)} cm)`, rows.springs);
}

if (part === 'all' || part === 'stacks') {
  const stacks = [];
  for (const [name, kind, size] of [['coluna de 30', 'column', 30], ['torre de 36', 'tower', 36]]) {
    for (const method of [0, 1]) {
      const run = lab(kind, size, method);
      const before = run(600);
      const after = run(3600);
      stacks.push({ cena: name, método: METHODS[method], 'deslocamento máx. desde a montagem (m)': round(after.moved, 4), 'topo aos 10 s (m)': round(before.top, 3), 'topo aos 70 s (m)': round(after.top, 3) });
    }
  }
  table('Pilhas paradas, 10 iterações', stacks);

  for (const [title, kind, size] of [['pilha de 100 blocos', 'pile', 100], ['pêndulo de 50 corpos', 'pendulum', 0]]) {
    const residual = [0, 1].map((method) => { const run = lab(kind, size, method, 20); run(90); return run(1).residual; });
    table(`Resíduo por iteração, ${title} (AVBD: erro de posição RMS em m; impulsos: erro de velocidade RMS em m/s)`,
      residual[0].map((value, i) => ({ iteração: i + 1, AVBD: value.toExponential(2), impulsos: residual[1][i].toExponential(2) })));
  }
}

if (part === 'all' || part === 'time') {
  const times = [];
  for (const bodies of [25, 50, 100, 200, 400, 800]) {
    const row = { corpos: bodies };
    for (const method of [0, 1]) {
      const run = lab('pile', bodies, method);
      run(240);
      const sample = timed(run, 15, 8);
      row.contatos = sample.last.contacts;
      row[`${METHODS[method]} (ms/passo)`] = round(sample.ms, 3);
    }
    times.push(row);
  }
  table('Tempo por passo, mediana, 10 iterações', times);
}
