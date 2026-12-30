// Puts the WASM, the shaders and the bridge inside one HTML file. `--wip` writes only dist/wip.html.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const wasm = readFileSync(join(root, 'build/valley.wasm')).toString('base64');
const bridge = read('web/bridge.js');

// The workers start from Blob URLs, so that the page works from file://.
const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  bridge,
  `const SIM_WORKER = ${JSON.stringify(`${bridge}\n${read('web/sim-worker.js')}`)};`,
  read('web/engine.js'),
  read('web/shaders.js'),
  read('web/render.js'),
  read('web/sound.js'),
  read('web/gpu-solver.js'),
  read('web/gpu-engine.js'),
  read('web/gpu-fx.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const still = readFileSync(join(root, 'web/still.jpg')).toString('base64');
const html = read('web/index.html').replace('STILL', () => `data:image/jpeg;base64,${still}`).replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
const output = join(root, process.argv.includes('--wip') ? 'dist/wip.html' : 'dist/index.html');
mkdirSync(dirname(output), { recursive: true });
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
