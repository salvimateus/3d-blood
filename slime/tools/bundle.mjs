// Puts the WASM, the shaders and the scripts inside one HTML file.
// argv: output name (default dist/wip.html) and, for the page in progress, a few words about what changed.
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const shaders = Object.fromEntries(readdirSync(join(root, 'web/shaders')).sort().map((name) => [name, read('web/shaders', name)]));
const wasm = readFileSync(join(root, 'build/slime.wasm')).toString('base64');

const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  `const WORKER = ${JSON.stringify([read('web/bridge.js'), read('web/worker.js')].join('\n'))};`,
  read('web/input.js'),
  read('web/sound.js'),
  read('web/render.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const output = resolve(process.argv[2] ?? join(root, 'dist/wip.html'));
mkdirSync(dirname(output), { recursive: true });
let html = read('web/index.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
if (output.endsWith('wip.html')) {
  const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const note = process.argv[3] ?? 'build mais recente';
  html = html.replace('<main>', `<p style="position:fixed;right:.5rem;top:3.4rem;z-index:9;font:.72rem system-ui;color:#d8d2c4;background:rgb(0 0 0 / .65);padding:.15rem .5rem;border-radius:.4rem;pointer-events:none;max-width:60vw">Em andamento · ${time} · ${note}</p>\n  <main>`);
}
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
