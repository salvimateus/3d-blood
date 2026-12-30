// Puts the WASM, the shaders and the bridge inside one HTML file.
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const shaders = Object.fromEntries(readdirSync(join(root, 'web/shaders')).sort().map((name) => [name, read('web/shaders', name)]));
const wasm = readFileSync(join(root, 'build/popcorn.wasm')).toString('base64');

const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  read('web/main.js'),
  read('web/sound.js'),
  `{\n${read('web/game.js')}}`,
].join('\n').replaceAll('</script', '<\\/script');

const output = resolve(process.argv[2] ?? join(root, 'dist/index.html'));
mkdirSync(dirname(output), { recursive: true });
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
// Written aside and renamed, so that nobody ever opens half a page.
const partial = join(root, 'build/index.html.partial');
writeFileSync(partial, html);
renameSync(partial, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
