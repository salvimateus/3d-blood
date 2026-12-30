// Puts the WebAssembly, the policy, the clips, the shaders and the scripts in one HTML file.
// Usage: node tools/bundle.mjs [output]
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(root, path), 'utf8');
const base64 = (path) => readFileSync(join(root, path)).toString('base64');
// ADD_GAME names another export, for a work-in-progress page.
const game = process.env.ADD_GAME ?? 'build/game';
const meta = JSON.parse(read(`${game}/meta.json`));
const shaders = {
  sceneVert: read('web/shaders/scene.vert'),
  sceneFrag: read('web/shaders/scene.frag'),
  shadowVert: read('web/shaders/shadow.vert'),
  shadowFrag: read('web/shaders/shadow.frag'),
};

const script = [
  '// Motion clips and physics model from MimicKit (Apache-2.0); see THIRD-PARTY-NOTICES.md. Private experiment.',
  `const WASM = '${base64('build/add.wasm')}';`,
  `const WEIGHTS = '${base64(`${game}/policy.bin`)}';`,
  `const RUN_WEIGHTS = '${meta.runner ? base64(`${game}/policy_run.bin`) : ''}';`,
  `const SKILL_WEIGHTS = {${(meta.skills ?? []).map((name) => `${name}: '${base64(`${game}/policy_${name}.bin`)}'`).join(', ')}};`,
  `const FRAMES = '${base64(`${game}/frames.bin`)}';`,
  `const CLIPS = '${base64(`${game}/clips.bin`)}';`,
  `const META = ${JSON.stringify(meta)};`,
  `const SHADERS = ${JSON.stringify(shaders)};`,
  read('web/render.js'),
  read('web/sound.js'),
  read('web/input.js'),
  read('web/film.js'),
  read('web/main.js'),
].join('\n').replaceAll('</script', '<\\/script');

const output = resolve(process.argv[2] ?? join(root, 'dist/index.html'));
mkdirSync(dirname(output), { recursive: true });
const html = read('web/index.html').replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
// Written aside and renamed, so that nobody ever opens half a page.
const partial = join(root, 'build/index.html.partial');
writeFileSync(partial, html);
renameSync(partial, output);
console.log(`${output}: ${(html.length / 1024 / 1024).toFixed(1)} MiB, policy of iteration ${meta.iteration}`);
