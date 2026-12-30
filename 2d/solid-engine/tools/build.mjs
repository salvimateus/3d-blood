// node build.mjs <game dir> [wip|final] : compiles engine + game to WASM and writes one HTML file.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const engine = join(dirname(fileURLToPath(import.meta.url)), '..');
const game = resolve(process.argv[2]);
const target = process.argv[3] ?? 'wip';
const work = join(game, 'build');
const src = join(work, 'src');
rmSync(src, { recursive: true, force: true });
mkdirSync(src, { recursive: true });
for (const [dir, prefix] of [[join(engine, 'src'), 'engine_'], [join(game, 'src'), '']]) {
  for (const name of readdirSync(dir)) if (name.endsWith('.blood')) copyFileSync(join(dir, name), join(src, prefix + name));
}
writeFileSync(join(work, 'package.blood'), `/// ${basename(game)}: the shared 2D AVBD solver with the rules of this game.
Package {
    name: "solid"
    toolchain: "0.0.26"
    entry: "solid.root"
    caps: []
    ffi: Ffi { symbols: ["solid_*"] }
}
`);
const blood = process.env.BLOOD ?? join(homedir(), '.blood/bin/blood');
const env = { ...process.env, BLOOD_JOBS: '3' };
if (target === 'test') {
  execFileSync(blood, ['test', ...process.argv.slice(4)], { cwd: work, stdio: 'inherit', env });
  process.exit(0);
}
execFileSync(blood, ['build', 'solid.root', '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '-o', join(work, 'solid.wasm')], { cwd: work, stdio: 'inherit', env });

const wasm = readFileSync(join(work, 'solid.wasm')).toString('base64');
const shared = (name) => readFileSync(join(engine, 'web', name), 'utf8');
const own = (name) => (existsSync(join(game, 'web', name)) ? readFileSync(join(game, 'web', name), 'utf8') : '');
const theme = own('theme.js');
const worker = `const WASM = ${JSON.stringify(wasm)};\n${shared('host.js')}`;
const script = [
  `const WASM = ${JSON.stringify(wasm)};`,
  `const WORKER = ${JSON.stringify(worker)};`,
  own('art.js'), theme, shared('host.js'), shared('gfx.js'), shared('input.js'), shared('sound.js'), shared('main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const title = /title:\s*'([^']*)'/.exec(theme)?.[1] ?? basename(game);
const html = shared('index.html')
  .replaceAll('<!--TITLE-->', title)
  .replace('<!--CSS-->', () => own('style.css'))
  .replace('<!--HUD-->', () => own('hud.html'))
  .replace('<!--CONTROLS-->', () => own('controls.html'))
  .replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
const output = join(game, 'dist', target === 'final' ? 'index.html' : 'wip.html');
mkdirSync(dirname(output), { recursive: true });
// Written aside and renamed, so that nobody ever opens half a page.
writeFileSync(`${output}.tmp`, html);
renameSync(`${output}.tmp`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
