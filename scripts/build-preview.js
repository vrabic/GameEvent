// Builds dist/preview: the whole portal as static files, with the rooms running
// inside the page and bots as opponents. For showing the games without a server.
//   npm run preview                  the portal: start page, lobby and all games
//   npm run preview -- comet-run     one game only, with its picture on the start page
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { games } from '../src/games/index.js';

const id = process.argv[2];
const game = games.get(id);
if (id && !game) throw new Error(`There is no game "${id}". Known: ${[...games.keys()].join(', ')}`);

const root = new URL('../', import.meta.url);
const out = new URL('dist/preview/', root);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL('public/', root), new URL('public/', out), { recursive: true });
await cp(new URL('src/', root), new URL('src/', out), { recursive: true });
await cp(new URL('scripts/preview-net.js', root), new URL('public/net.js', out));

// The page moves up one level, so that src/ is inside what gets published.
let html = (await readFile(new URL('public/index.html', out), 'utf8')).replaceAll('"./', '"./public/');
if (game) {
  // Of the other games, only what this one borrows from them stays.
  const own = (file) => file.startsWith(`${id}/`);
  for (const half of ['public/games/', 'src/games/']) {
    const folder = new URL(half, out);
    const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
      .filter((f) => f.isFile()).map((f) => relative(fileURLToPath(folder), join(f.parentPath, f.name)).replaceAll('\\', '/'));
    const kept = new Set(files.filter(own));
    for (const file of kept) { // grows while it is walked
      if (!file.endsWith('.js')) continue;
      const code = await readFile(new URL(file, folder), 'utf8');
      for (const [, path] of code.matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)) {
        const borrowed = posix.join(posix.dirname(file), path);
        if (files.includes(borrowed)) kept.add(borrowed);
      }
    }
    for (const file of files) if (!kept.has(file)) await rm(new URL(file, folder));
  }
  // The big screen and the question form need a server.
  const unused = ['screen.html', 'party/screen.js', 'party/holo.js', 'party/vendor/', 'questions.html', 'questions.js'];
  for (const page of unused) await rm(new URL(page, new URL('public/', out)), { recursive: true, force: true });
  await writeFile(new URL('src/games/index.js', out), `import { ${game.name} } from './${id}/game.js';

// This preview holds one game.
export const games = new Map([[${game.name}.id, ${game.name}]]);
`);
  html = html
    .replace('<html lang="en">', `<html lang="en" data-game="${id}" data-title="${game.title}">`)
    .replace(/<title>.*<\/title>/, `<title>${game.title} preview</title>
<link rel="artifact-thumbnail" href="./public/games/${id}/cover.jpg">
<meta name="claude:search" content="Playable preview of the party game ${game.title}, against bots, on a laptop or a phone.">`);
} else {
  html = html.replace('<title>Game night</title>', `<title>Game night preview</title>
<meta name="claude:search" content="Playable preview of the whole party game portal: start page, lobby and all games, against bots, on a laptop or a phone.">`);
}
await writeFile(new URL('index.html', out), html);
await rm(new URL('public/index.html', out));
console.log(`Built ${fileURLToPath(out)}`);
