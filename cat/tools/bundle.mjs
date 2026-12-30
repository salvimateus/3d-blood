// Puts the WASM, the shaders and the bridge inside one HTML file.
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const shaders = Object.fromEntries(readdirSync(join(root, 'web/shaders')).sort().map((name) => [name, read('web/shaders', name)]));
const wasm = readFileSync(join(root, 'build/cat.wasm')).toString('base64');

const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  read('web/sound.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

mkdirSync(join(root, 'dist'), { recursive: true });
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
// The rename is atomic, so nobody ever opens a partial file.
const partial = join(root, 'build/index.html.partial');
writeFileSync(partial, html);
renameSync(partial, join(root, 'dist/index.html'));
console.log(`dist/index.html: ${(html.length / 1024).toFixed(0)} KiB`);
