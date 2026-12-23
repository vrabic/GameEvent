// Builds dist/preview: the whole portal as static files, with the rooms running
// inside the page and bots as opponents. For showing the games without a server.
//   npm run preview                  the portal
//   npm run preview -- comet-run     one game: its picture on the start page, and chosen in the lobby
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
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
  html = html
    .replace('<html lang="en">', `<html lang="en" data-game="${id}" data-title="${game.title}">`)
    .replace(/<title>.*<\/title>/, `<title>${game.title} preview</title>
<link rel="artifact-thumbnail" href="./public/games/${id}/cover.jpg">
<meta name="claude:search" content="Playable preview of the party game ${game.title}, against bots, on a laptop or a phone.">`);
}
await writeFile(new URL('index.html', out), html);
await rm(new URL('public/index.html', out));
console.log(`Built ${fileURLToPath(out)}`);
