// Puts the WASM, the shaders, the worker and the bridge inside one HTML file.
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const shaders = Object.fromEntries(readdirSync(join(root, 'web/shaders')).sort().map((name) => [name, read('web/shaders', name)]));
const wasm = readFileSync(join(root, 'build/hair.wasm')).toString('base64');

const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  `const WORKER = ${JSON.stringify(read('web/worker.js'))};`,
  read('web/hair/renderer.js'),
  read('web/audio.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const output = resolve(process.argv[2] ?? join(root, 'dist/index.html'));
mkdirSync(dirname(output), { recursive: true });
// A second argument marks a page in progress: the line in its corner says when it was built and
// what changed.
const note = process.argv[3];
const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const badge = note
  ? `<p id="wip" style="position:fixed;left:0.6rem;bottom:0.4rem;z-index:5;max-width:min(24rem,60vw);padding:0.2rem 0.5rem;border-radius:0.4rem;background:rgb(240 201 164 / 0.9);color:#23150c;font-size:0.72rem;pointer-events:none">Em andamento · ${time} · ${escaped(note)}</p>\n`
  : '';
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `${badge}<script type="module">\n${script}</script>`);
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
