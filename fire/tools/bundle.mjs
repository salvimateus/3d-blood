// Puts the WASM and the scripts inside one HTML file. `--wip` writes only dist/wip.html.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const wasm = readFileSync(join(root, 'build/fire.wasm')).toString('base64');
const script = [`const WASM = ${JSON.stringify(wasm)};`, read('web/loader.js').split('// One strip')[0], read('web/gas.js'), read('web/render.js'), read('web/sound.js'), read('web/main.js')]
  .join('\n').replaceAll('</script', '<\\/script');
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
const output = join(root, process.argv.includes('--wip') ? 'dist/wip.html' : 'dist/index.html');
mkdirSync(dirname(output), { recursive: true });
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
