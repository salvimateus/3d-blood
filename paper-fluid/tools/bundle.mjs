// Puts the WASM, the shaders and the bridge inside one HTML file.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const wasm = readFileSync(join(root, 'build/fluid.wasm')).toString('base64');
const bridge = read('web/bridge.js');

// The workers start from Blob URLs, so that the page works from file://.
const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  bridge,
  `const SIM_WORKER = ${JSON.stringify(`${bridge}\n${read('web/sim-worker.js')}`)};`,
  `const MESH_WORKER = ${JSON.stringify(`${bridge}\n${read('web/mesh-worker.js')}`)};`,
  read('web/shaders.js'),
  read('web/render.js'),
  read('web/sound.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const output = resolve(process.argv[2] ?? join(root, 'dist/index.html'));
mkdirSync(dirname(output), { recursive: true });
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);

// Every build also writes the page in progress, marked with its time and with what changed.
const note = read('tools/wip-note.txt').trim().replace(/[<>&]/g, '');
const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const badge = `<p style="position:fixed;left:.4rem;bottom:.2rem;font:.6875rem/1.3 system-ui,sans-serif;color:#fff;background:#000a;padding:.1rem .4rem;border-radius:.35rem;pointer-events:none;z-index:9">Em andamento · ${time} · ${note}</p>`;
const wip = join(root, 'dist/wip.html');
writeFileSync(`${wip}.tmp`, html.replace('</body>', () => `${badge}\n</body>`));
renameSync(`${wip}.tmp`, wip);
console.log(`${wip}: em andamento, ${time}`);
