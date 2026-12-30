// Puts the WASM, the shared page code and the code of one game inside one HTML file.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const name = process.argv[2];
const game = join(engine, '..', name);
const read = (...parts) => readFileSync(join(...parts), 'utf8');
const wasm = readFileSync(join(engine, 'build', name, 'fx.wasm')).toString('base64');
const bridge = read(engine, 'web/bridge.js');

// The worker starts from a Blob URL, so that the page works from file://.
const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const WORKER = ${JSON.stringify(`${bridge}\n${read(engine, 'web/worker.js')}`)};`,
  read(engine, 'web/render.js'),
  read(engine, 'web/sound.js'),
  // A game may have more files than game.js; they come first.
  ...readdirSync(join(game, 'web')).filter((file) => file.endsWith('.js') && file !== 'game.js').map((file) => read(game, 'web', file)),
  read(game, 'web/game.js'),
  read(engine, 'web/shell.js'),
].join('\n').replaceAll('</script', '<\\/script');

const title = /title:\s*'([^']+)'/.exec(read(game, 'web/game.js'))?.[1] ?? name;
const html = read(engine, 'web/page.html')
  .replace('<!--TITLE-->', () => title)
  .replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);

// Written aside and renamed, so that nobody ever opens half a page.
const write = (file, text) => {
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
};
mkdirSync(join(game, 'dist'), { recursive: true });
const note = existsSync(join(game, 'wip-note.txt')) ? read(game, 'wip-note.txt').trim().replace(/[<>&]/g, '') : '';
const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const badge = `<p style="position:fixed;left:.4rem;bottom:.2rem;font:.6875rem/1.3 system-ui,sans-serif;color:#fff;background:#000a;padding:.1rem .4rem;border-radius:.35rem;pointer-events:none;z-index:9">Em andamento · ${time} · ${note}</p>`;
write(join(game, 'dist/wip.html'), html.replace('</body>', () => `${badge}\n</body>`));
if (!process.argv.includes('--wip')) write(join(game, 'dist/index.html'), html);
console.log(`${name}: ${(html.length / 1024).toFixed(0)} KiB, ${time}`);
