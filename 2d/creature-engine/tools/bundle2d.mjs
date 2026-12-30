// Puts the WebAssembly, the body, the clips and the scripts of a game in one HTML file.
// Usage: node bundle2d.mjs <game folder> <output>
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = dirname(dirname(fileURLToPath(import.meta.url)));
const [game, output] = process.argv.slice(2);
const read = (path) => readFileSync(path, 'utf8');
const script = [
  '// Motion clips derived from MimicKit (Apache-2.0). Private experiment.',
  `const WASM = '${readFileSync(join(engine, 'build/creature.wasm')).toString('base64')}';`,
  `const DATA = ${read(join(game, 'build/data.json'))};`,
  read(join(game, 'web/art.js')),
  read(join(game, 'web/main.js')),
].join('\n').replaceAll('</script', '<\\/script');
const html = read(join(game, 'web/index.html')).replace('<!--SCRIPT-->', () => `<script type="module">\n${script}</script>`);
writeFileSync(`${output}.partial`, html);
renameSync(`${output}.partial`, output);
console.log(`${output}: ${(html.length / 1024).toFixed(0)} KiB`);
