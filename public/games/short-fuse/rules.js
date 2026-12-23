// Constants and movement shared by the server and the browser.
// Positions are integers: 1000 units are one tile, so both sides compute the same result.

export const UNIT = 1000;
export const TICK_RATE = 20;
export const secs = (s) => Math.round(s * TICK_RATE);

export const FLOOR = '.';
export const WALL = '#';
export const CRATE = '%';
export const RUBBLE = 'X';
/** Power-ups lie on the floor and are stored in the grid under their own letter. */
export const POWERUPS = { b: 'Extra bomb', f: 'Longer blast', s: 'Faster boots', k: 'Bomb kick', h: 'Shield' };

export const DIRS = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
export const DIR_NAMES = ['up', 'right', 'down', 'left'];

export const COUNTDOWN = secs(3);
export const FUSE = secs(2.5);
export const FLAME = secs(0.45);
export const COLLAPSE_START = secs(100);
export const COLLAPSE_EVERY = secs(4);
export const COLLAPSE_WARNING = secs(2);
export const SHIELD_GRACE = secs(1.5);
export const KICK_STEP = 2; // ticks per tile for a kicked bomb

export const START = { bombs: 1, range: 2, speed: 0 };
export const MAX = { bombs: 8, range: 10, speed: 5 };
export const speedOf = (level) => 220 + level * 28; // units per tick

export const FLAG = { alive: 1, kick: 2, shield: 4, grace: 8, moving: 16 };

export const isSolid = (tile) => tile === WALL || tile === CRATE || tile === RUBBLE || tile === undefined;
export const tileOf = (v) => Math.round(v / UNIT);
export const overlaps = (p, cx, cy) => Math.abs(p.x - cx * UNIT) < UNIT && Math.abs(p.y - cy * UNIT) < UNIT;

/** How many rings of tiles lie between a tile and the edge of the map. The outer wall is ring 0. */
export const ringOf = (x, y, w, h) => Math.min(x, y, w - 1 - x, h - 1 - y);

/**
 * Moves p one tick in a direction. At least one of p.x / p.y is always exactly on a tile centre.
 * When p stands between two lanes it slides towards the one that is open, which makes corners easy.
 * @param {(x:number,y:number)=>boolean} blocked
 * @returns {boolean} whether p moved
 */
export function move(p, dir, speed, blocked) {
  const [dx, dy] = DIRS[dir];
  const along = dx ? 'x' : 'y';
  const across = dx ? 'y' : 'x';
  const sign = dx + dy;
  const isBlocked = (a, c) => (dx ? blocked(a, c) : blocked(c, a));
  let left = speed;

  const offset = p[across] - tileOf(p[across]) * UNIT;
  if (offset) {
    const near = tileOf(p[across]);
    const ahead = tileOf(p[along]) + sign;
    const lane = [near, near + Math.sign(offset)].find((c) => !isBlocked(ahead, c));
    if (lane === undefined) return false;
    const gap = lane * UNIT - p[across];
    const slide = Math.min(Math.abs(gap), left);
    p[across] += Math.sign(gap) * slide;
    left -= slide;
    if (p[across] !== lane * UNIT || !left) return true;
  }

  const lane = p[across] / UNIT;
  const next = sign > 0 ? Math.floor(p[along] / UNIT) + 1 : Math.ceil(p[along] / UNIT) - 1;
  if (isBlocked(next, lane)) return left !== speed;
  let target = p[along] + sign * left;
  const passesCentre = sign * (target - next * UNIT) > 0;
  if (passesCentre && isBlocked(next + sign, lane)) target = next * UNIT;
  p[along] = target;
  return true;
}

/** Tries the wanted directions in order. Holding two keys turns at the next opening. */
export function moveAny(p, wanted, speed, blocked) {
  for (const dir of wanted) if (move(p, dir, speed, blocked)) return dir;
  return null;
}

/** Tiles reached by a blast. Crates are reached but stop it. */
export function blastTiles(x, y, range, tileAt) {
  const tiles = [[x, y]];
  for (const [dx, dy] of Object.values(DIRS)) {
    for (let i = 1; i <= range; i++) {
      const tile = tileAt(x + dx * i, y + dy * i);
      if (tile === WALL || tile === RUBBLE || tile === undefined) break;
      tiles.push([x + dx * i, y + dy * i]);
      if (tile === CRATE) break;
    }
  }
  return tiles;
}
