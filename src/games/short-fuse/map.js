import { CRATE, FLOOR, UNIT, WALL } from '../../../public/games/short-fuse/rules.js';

/** Small deterministic random generator, so that tests and replays are repeatable. */
export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sides are odd so that the pillars line up with the outer wall. */
export function sizeFor(players) {
  if (players <= 4) return [21, 15];
  if (players <= 8) return [27, 21];
  if (players <= 14) return [35, 25];
  return [41, 31];
}

/** Picks start tiles as far from each other as possible, beginning in the corners. */
export function spawnTiles(w, h, count) {
  const picked = [[1, 1], [w - 2, h - 2], [w - 2, 1], [1, h - 2]].slice(0, count);
  const free = [];
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) free.push([x, y]);
  const gap = ([x, y]) => Math.min(...picked.map(([a, b]) => Math.hypot(a - x, b - y)));
  while (picked.length < count) {
    let best = free[0];
    let bestGap = -1;
    for (const tile of free) {
      const g = gap(tile);
      if (g > bestGap) [best, bestGap] = [tile, g];
    }
    picked.push(best);
  }
  return picked;
}

export function createMap(w, h, spawns, random, crateShare = 0.68) {
  const grid = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const edge = !x || !y || x === w - 1 || y === h - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;
      const nearSpawn = spawns.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) <= 2);
      grid.push(edge || pillar ? WALL : !nearSpawn && random() < crateShare ? CRATE : FLOOR);
    }
  }
  return grid;
}

export const toUnits = ([x, y]) => ({ x: x * UNIT, y: y * UNIT });
