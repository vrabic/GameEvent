// Makes public/games/atlas-astray/map-data.js, the map of the game Atlas Astray,
// from Natural Earth (https://www.naturalearthdata.com), which is in the public
// domain. Only needed to change the map; the result is kept in the repository.
//   node scripts/build-atlas-map.js
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SOURCE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson';
const folder = await mkdtemp(join(tmpdir(), 'atlas-'));

for (const name of ['ne_10m_admin_0_countries_deu', 'ne_10m_lakes']) {
  const response = await fetch(`${SOURCE}/${name}.geojson`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  await writeFile(join(folder, `${name}.json`), await response.text());
}

const mapshaper = (...args) => execFileSync('npx', ['--yes', 'mapshaper@0.8.32', ...args], { cwd: folder, stdio: 'inherit' });
mapshaper('ne_10m_lakes.json', '-filter-islands', 'min-area=1500km2', '-simplify', 'weighted', '4%', '-dissolve', '-o', 'lakes.json', 'format=geojson');
mapshaper('ne_10m_admin_0_countries_deu.json', '-filter', 'ADMIN !== "Antarctica"',
  '-simplify', 'weighted', '6%', 'keep-shapes', '-filter-islands', 'min-area=40km2',
  '-innerlines', '+', 'name=borders', '-dissolve', 'target=1', '+', 'name=land',
  '-i', 'lakes.json', 'name=lakes', '-o', 'map.json', 'format=topojson', 'quantization=30000', 'target=land,borders,lakes');

const { transform, arcs, objects } = JSON.parse(await readFile(join(folder, 'map.json'), 'utf8'));
const arcsOf = (name) => objects[name].geometries.flatMap((g) => g.arcs);
const map = {
  transform,
  land: arcsOf('land').flat(objects.land.geometries[0].type === 'MultiPolygon' ? 1 : 0),
  lakes: arcsOf('lakes').flat(objects.lakes.geometries[0].type === 'MultiPolygon' ? 1 : 0),
  borders: objects.borders.geometries.flatMap((g) => (g.type === 'MultiLineString' ? g.arcs : [g.arcs])),
  arcs: arcs.map((arc) => arc.flat()),
};
await writeFile(new URL('../public/games/atlas-astray/map-data.js', import.meta.url),
  `// Made with Natural Earth (public domain) by scripts/build-atlas-map.js. Do not edit by hand.
// Lines are arcs of [x, y] steps, as in TopoJSON; a negative index ~i is arc i backwards.
export default ${JSON.stringify(map)};
`);
await rm(folder, { recursive: true });
