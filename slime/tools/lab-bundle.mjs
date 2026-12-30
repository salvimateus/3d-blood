// Puts the test room of the body in one HTML file: dist/lab.html.
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const shaders = Object.fromEntries(readdirSync(join(root, 'web/shaders')).sort().map((name) => [name, read('web/shaders', name)]));
const script = [
  `const WASM = ${JSON.stringify(readFileSync(join(root, 'build/slime.wasm')).toString('base64'))};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  `const WORKER_SOURCE = ${JSON.stringify(read('web/lab-bridge.js'))};`,
  read('web/goo-render.js'),
  read('web/lab.js'),
].join('\n').replaceAll('</script', '<\\/script');
const output = join(root, 'dist/lab.html');
writeFileSync(`${output}.tmp`, read('web/lab.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`));
renameSync(`${output}.tmp`, output);
console.log(output);
