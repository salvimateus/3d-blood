// Puts the WASM, the shaders and the page code inside one HTML file.
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const shaders = Object.fromEntries(readdirSync(join(root, 'web/shaders')).sort().map((name) => [name, read('web/shaders', name)]));
const wasm = readFileSync(join(root, 'build/walk.wasm')).toString('base64');

const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  read('web/sound.js'),
  read('web/render.js'),
  read('web/input.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const output = resolve(process.argv[2] ?? join(root, 'dist/index.html'));
mkdirSync(dirname(output), { recursive: true });
// A second argument marks a build in progress with its time and what changed.
const note = process.argv[3];
const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const banner = note
  ? `<p style="position:fixed;left:0.6rem;top:3.6rem;z-index:9;max-width:15rem;padding:0.3rem 0.6rem;border-radius:0.5rem;background:oklch(20% 0.04 50 / 0.85);color:oklch(90% 0.14 85);font:600 0.75rem system-ui,sans-serif;pointer-events:none">Em andamento · ${time} · ${note.replaceAll('<', '&lt;')}</p>`
  : '';
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `${banner}<script type="module">\n${script}</script>`);
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
