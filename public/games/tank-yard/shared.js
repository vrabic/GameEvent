// Rules and geometry used by both halves of the game. It lives in public/ because
// the browser cannot import from src/.
// Distances are in tiles, angles in radians, durations in ticks.

export const TICK_RATE = 30;
export const seconds = (s) => Math.round(s * TICK_RATE);

export const TANK_RADIUS = 0.42;
export const TANK_SPEED = 4.2 / TICK_RATE;
export const TURN_SPEED = 11 / TICK_RATE;
export const MAX_HP = 3;

export const FLOOR = 0;
export const STEEL = 1; // blocks tanks, shells bounce off it
export const BRICK = 2; // blocks tanks and shells until it is shot away
export const TRENCH = 3; // blocks tanks, shells fly across
export const BRICK_HP = 2;

export const SHELL_SPEED = 12 / TICK_RATE;

// Bits in the state column of a frame, see src/games/tank-yard/game.js.
export const FLAG = { SPAWN_SHIELD: 1, ARMOR: 2, RAPID: 4, TRIPLE: 8, GONE: 16 };
export const PICKUPS = ['repair', 'armor', 'rapid', 'triple'];

/** Small seeded random generator, so that a seed always gives the same arena. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Obstacles are 4x4 and always have a lane two tiles wide around them,
// which keeps every part of the arena reachable.
const STAMPS = [
  ['#bb#', 'b..b', '....', '#bb#'],
  ['##..', '#...', '...#', '..##'],
  ['.bb.', 'b##b', 'b##b', '.bb.'],
  ['~~~~', '~~~~', '....', 'bbbb'],
  ['#..#', '....', '....', '#..#'],
  ['bbb.', 'b...', 'b..#', '..##'],
  ['.~~.', '~~~~', '~~~~', '.~~.'],
  ['####', '....', '....', 'bbbb'],
  ['b.b.', '.b.b', 'b.b.', '.b.b'],
  ['#...', '#bb.', '.bb#', '...#'],
];
const CENTER_STAMP = ['b##b', '#..#', '....', 'b##b'];
const TILE_OF = { '.': FLOOR, '#': STEEL, b: BRICK, '~': TRENCH };
const PITCH = 6;

export function arenaSizeFor(players) {
  if (players <= 6) return { cols: 4, rows: 2 };
  if (players <= 12) return { cols: 5, rows: 3 };
  return { cols: 6, rows: 3 };
}

/** Builds an arena that looks the same from both ends (rotated by 180 degrees). */
export function createArena({ cols, rows, seed }) {
  const w = cols * PITCH + 4;
  const h = rows * PITCH + 4;
  const tiles = new Uint8Array(w * h);
  const random = seededRandom(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) tiles[y * w + x] = STEEL;
    }
  }
  const cells = cols * rows;
  for (let cell = 0; cell < Math.ceil(cells / 2); cell++) {
    const isCenter = cells % 2 === 1 && cell === (cells - 1) / 2;
    const stamp = isCenter ? CENTER_STAMP : STAMPS[Math.floor(random() * STAMPS.length)];
    const turns = isCenter ? 0 : Math.floor(random() * 4);
    const left = 3 + (cell % cols) * PITCH;
    const top = 3 + Math.floor(cell / cols) * PITCH;
    for (let sy = 0; sy < 4; sy++) {
      for (let sx = 0; sx < 4; sx++) {
        let [x, y] = [sx, sy];
        for (let i = 0; i < turns; i++) [x, y] = [3 - y, x];
        const tile = TILE_OF[stamp[sy][sx]];
        const index = (top + y) * w + left + x;
        tiles[index] = tile;
        tiles[tiles.length - 1 - index] = tile;
      }
    }
  }
  const brickTiles = [];
  tiles.forEach((tile, index) => tile === BRICK && brickTiles.push(index));
  return { cols, rows, seed, w, h, tiles, brickTiles };
}

/** Pushes a circle out of every tile that tanks cannot enter. */
export function pushOutOfWalls(arena, body, radius = TANK_RADIUS) {
  for (let pass = 0; pass < 2; pass++) {
    const x0 = Math.floor(body.x - radius);
    const x1 = Math.floor(body.x + radius);
    const y0 = Math.floor(body.y - radius);
    const y1 = Math.floor(body.y + radius);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (arena.tiles[ty * arena.w + tx] === FLOOR) continue;
        const dx = body.x - Math.max(tx, Math.min(body.x, tx + 1));
        const dy = body.y - Math.max(ty, Math.min(body.y, ty + 1));
        const distance = Math.hypot(dx, dy);
        if (distance === 0 || distance >= radius) continue;
        body.x += (dx / distance) * (radius - distance);
        body.y += (dy / distance) * (radius - distance);
      }
    }
  }
}

export function angleDifference(from, to) {
  const d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) return d - Math.PI * 2;
  if (d < -Math.PI) return d + Math.PI * 2;
  return d;
}

/**
 * Drives a tank for one tick. The hull turns towards the wanted direction and
 * goes backwards when that is the shorter way round.
 */
export function driveTank(arena, tank, move) {
  const length = Math.hypot(move.x, move.y);
  if (length < 0.1) return;
  const throttle = Math.min(1, length);
  let target = Math.atan2(move.y, move.x);
  let gear = 1;
  if (Math.abs(angleDifference(tank.hull, target)) > Math.PI / 2 + 0.01) {
    target += Math.PI;
    gear = -1;
  }
  const turn = angleDifference(tank.hull, target);
  tank.hull = angleDifference(0, tank.hull + Math.max(-TURN_SPEED, Math.min(TURN_SPEED, turn)));
  const grip = Math.max(0, Math.cos(angleDifference(tank.hull, target)));
  const speed = TANK_SPEED * throttle * grip * gear;
  tank.x += Math.cos(tank.hull) * speed;
  tank.y += Math.sin(tank.hull) * speed;
  pushOutOfWalls(arena, tank);
}
