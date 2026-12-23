// Builds dist/preview: the whole portal as static files, with the rooms running
// inside the page and bots as opponents. For showing the games without a server.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('dist/preview/', root);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL('public/', root), new URL('public/', out), { recursive: true });
await cp(new URL('src/', root), new URL('src/', out), { recursive: true });
await cp(new URL('scripts/preview-net.js', root), new URL('public/net.js', out));

// The page moves up one level, so that src/ is inside what gets published.
const html = await readFile(new URL('public/index.html', out), 'utf8');
await writeFile(new URL('index.html', out), html.replaceAll('"./', '"./public/'));
await rm(new URL('public/index.html', out));
console.log(`Built ${fileURLToPath(out)}`);
