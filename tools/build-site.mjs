// Collects the finished pages in site/, with one clean folder for each demo. Usage: node tools/build-site.mjs [site address]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, 'site');
const address = (process.argv[2] ?? 'https://salvi-blood.vercel.app').replace(/\/$/, '');

const routes = {
  'german-shepherd/dist/': '3d/pastor-alemao/',
  'hero-popcorn/dist/': '3d/ze-pipoca/',
  'paper-avbd/dist/': '3d/guindaste/',
  'slingshot/dist/': '3d/estilingue/',
  'slime/dist/': '3d/slime/',
  'paper-merge-split/dist/': '3d/areia/',
  'valley-water/dist/': '3d/vale/',
  'paper-fluid/dist/': '3d/aquario/',
  'jelly/dist/': '3d/gelatina/',
  'paper-hair/dist/': '3d/cabelo/',
  'paper-add/dist/': '3d/boneco/',
  'heart/dist/': '3d/coracao/',
  'cat/dist/': '3d/gato/',
  'sword-realistic/dist/': '3d/espada-medieval/',
  'sword-cartoon/dist/': '3d/espada-encantada/',
  'trainer/dist/': '3d/personal-trainer/',
};
for (const game of ['vale', 'aquario', 'demolicao', 'areia', 'estilingue', 'slime', 'gelatina', 'tecido', 'cabelo', 'boneco', 'bicho']) {
  routes[`2d/${game}/dist/`] = `2d/${game}/`;
}
const files = {
  'warrior-film/dist/warrior2.mp4': 'filmes/guerreira.mp4',
  'docs/media/cloth.mp4': 'filmes/tecido.mp4',
};

const copy = (from, to) => {
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(join(root, from), join(out, to));
};

// Keep .vercel: it links the folder to its project.
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) if (name !== '.vercel') rmSync(join(out, name), { recursive: true, force: true });
let page = readFileSync(join(root, 'index.html'), 'utf8').replaceAll('https://salvimateus.github.io/3d-blood', address);

for (const [from, to] of Object.entries(files)) {
  copy(from, to);
  page = page.replaceAll(`'${from}'`, `'${to}'`);
}
for (const [from, to] of Object.entries(routes)) {
  if (!page.includes(`'${from}'`)) continue;
  copy(`${from}index.html`, `${to}index.html`);
  page = page.replaceAll(`'${from}'`, `'${to}'`);
}

const missing = page.match(/'[^' ]*\/dist\/[^' ]*'/g);
if (missing) throw new Error(`Demos with no route: ${missing.join(', ')}`);

for (const [, image] of page.matchAll(/(docs\/media\/[\w-]+\.(?:webp|jpg|png))/g)) copy(image, image);
for (const [, image] of page.matchAll(/\['\w+', '[^']+', '([\w-]+)'/g)) {
  const path = `docs/media/${image}.webp`;
  if (!existsSync(join(root, path))) throw new Error(`No image: ${path}`);
  copy(path, path);
}
copy('docs/logo.svg', 'docs/logo.svg');
copy('LICENSE', 'LICENSE');
writeFileSync(join(out, 'index.html'), page);
writeFileSync(join(out, 'vercel.json'), `${JSON.stringify({ trailingSlash: true, redirects: ['/2d/', '/3d/', '/filmes/'].map((source) => ({ source, destination: '/', permanent: false })) }, null, 2)}\n`);
console.log(`site/ is ready for ${address}`);
