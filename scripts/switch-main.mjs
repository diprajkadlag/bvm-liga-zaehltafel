// Brings this design into the main project "bvm-liga".
//
//   node scripts/switch-main.mjs ../bvm-liga            shows what would change
//   node scripts/switch-main.mjs ../bvm-liga --write    changes the files on a new branch
//
// Only the look changes: pages, parts of the pages, colours and fonts. The match data, the
// database, the captain code and all rules stay as they are in the main project.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const write = args.includes('--write');
const target = path.resolve(args.find((a) => !a.startsWith('--')) ?? '../bvm-liga');
const { design } = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'));

// The look. Everything else in "src" is logic, and the main project keeps its own version of it.
const LOOK = ['src/App.tsx', 'src/main.tsx', 'src/index.css', 'src/components', 'src/pages', 'src/design'];
const LOGIC = ['src/config', 'src/context', 'src/domain', 'src/hooks', 'src/services', 'src/types', 'src/utils'];
const TESTS = design.tests; // tests that click through the pages, so each design has its own

const stop = (text) => {
  console.error(`STOP: ${text}`);
  process.exit(1);
};
const git = (...a) => {
  const r = spawnSync('git', a, { cwd: target, encoding: 'utf8' });
  if (r.status !== 0) stop(`git ${a.join(' ')}: ${r.stderr.trim()}`);
  return r.stdout.trim();
};
const files = (root, rel) => {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return [rel];
  return fs.readdirSync(full).flatMap((name) => files(root, `${rel}/${name}`));
};
const isText = (name) => /\.(tsx?|mjs|js|css|html|json|webmanifest|md)$/.test(name);
// The preview has its own names in the browser storage. Visitors of the main page keep their settings.
const toMain = (text) => text.replaceAll(`bvm_${design.prefix}_`, 'bvm_liga_').replaceAll(`bvm-${design.prefix}-`, 'bvm-liga-');
const lines = (text) => text.replaceAll('\r\n', '\n');

if (!fs.existsSync(path.join(target, 'package.json'))) stop(`there is no project in ${target}`);
if (JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8')).name !== 'bvm-liga') stop(`${target} is not the project "bvm-liga"`);
if (write && git('status', '--porcelain', '--untracked-files=no')) stop('the main project has changes that are not committed. Commit them first.');

const newer = LOGIC.flatMap((dir) => files(HERE, dir)).filter((rel) => {
  const main = path.join(target, rel);
  return !fs.existsSync(main) || lines(fs.readFileSync(main, 'utf8')) !== lines(toMain(fs.readFileSync(path.join(HERE, rel), 'utf8')));
});
// Pictures of the old pages for the long help text. This design has a short help without pictures.
const OLD_PICTURES = fs.existsSync(path.join(HERE, 'public/docs')) ? [] : ['public/docs'];
const remove = [...LOOK, ...TESTS, ...OLD_PICTURES].flatMap((rel) => files(target, rel));
const add = [...LOOK, ...TESTS].flatMap((rel) => files(HERE, rel));
console.log(`Design "${design.name}" for ${target}`);
console.log(`- old files of the look: ${remove.length}, new files: ${add.length}`);
console.log(`- logic files that differ from this preview (the main project keeps its own): ${newer.length}${newer.length ? `\n    ${newer.join('\n    ')}` : ''}`);
if (!write) {
  console.log('Nothing is changed yet. Start again with --write.');
  process.exit(0);
}

const branch = `design-${design.prefix}`;
git('switch', '-c', branch);
for (const rel of remove) fs.rmSync(path.join(target, rel));
for (const rel of add) {
  const to = path.join(target, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (isText(rel)) fs.writeFileSync(to, toMain(fs.readFileSync(path.join(HERE, rel), 'utf8')));
  else fs.copyFileSync(path.join(HERE, rel), to);
}
// No note "Design-Vorschau" on the main page
fs.writeFileSync(path.join(target, 'src/design/preview.ts'), "/** A line at the top of the page, only in a preview. */\nexport const PREVIEW_NOTE: string = '';\n");

// Name and description stay as on the main page, colours and fonts come from the design
const pick = (html, tag) => html.match(tag)?.[0] ?? stop(`not found in index.html: ${tag}`);
const TITLE = /<title>[\s\S]*?<\/title>/;
const DESCRIPTION = /<meta\s+name="description"\s+content="[^"]*"\s*\/>/;
const oldPage = fs.readFileSync(path.join(target, 'index.html'), 'utf8');
let page = toMain(fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'));
for (const tag of [TITLE, DESCRIPTION]) page = page.replace(pick(page, tag), () => pick(oldPage, tag));
fs.writeFileSync(path.join(target, 'index.html'), page);
const manifest = 'public/manifest.webmanifest';
const oldApp = JSON.parse(fs.readFileSync(path.join(target, manifest), 'utf8'));
const app = JSON.parse(fs.readFileSync(path.join(HERE, manifest), 'utf8'));
fs.writeFileSync(path.join(target, manifest), `${JSON.stringify({ ...oldApp, background_color: app.background_color, theme_color: app.theme_color }, null, 2)}\n`);

console.log(`Done on the branch "${branch}". The page on the internet did not change yet.`);
console.log(`Next steps in ${target}:
  1. npm run test:all
  2. git add -A
  3. git commit -m "Design ${design.name}"
  4. git switch main
  5. git merge --no-ff ${branch}
  6. git push            (GitHub publishes the page after some minutes)
Back to the old design:  git revert -m 1 HEAD  and then  git push`);
