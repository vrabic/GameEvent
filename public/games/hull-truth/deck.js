// The ship: where its rooms, walls and consoles are, who can walk where and who
// sees whom. Used by the server and by the browser.
export const WIDTH = 49;
export const HEIGHT = 32;
export const SPEED = 6; // tiles per second
export const REACH = 1.7; // how far a console can be worked from
export const SIGHT = 9;
export const DARK_SIGHT = 2.6; // while the lights are out
const RADIUS = 0.36;

const WALL = -2;
export const CORRIDOR = -1;

export const ROOMS = [
  { name: 'Galley', x: 25, y: 12, w: 9, h: 8 }, // everybody meets here, nothing to repair
  { name: 'Reactor', x: 15, y: 12, w: 9, h: 8 },
  { name: 'Bridge', x: 38, y: 12, w: 9, h: 8 },
  { name: 'Shields', x: 20, y: 1, w: 9, h: 7 },
  { name: 'Air supply', x: 20, y: 24, w: 9, h: 7 },
  { name: 'Engine', x: 2, y: 12, w: 9, h: 8 },
  { name: 'Comms', x: 32, y: 1, w: 9, h: 7 },
  { name: 'Cargo', x: 32, y: 24, w: 9, h: 7 },
  { name: 'Cooling', x: 8, y: 1, w: 9, h: 7 },
  { name: 'Water', x: 8, y: 24, w: 9, h: 7 },
];
const CORRIDORS = [[4, 9, 41, 2], [4, 21, 41, 2], [12, 11, 2, 10], [35, 11, 2, 10]];

/** How many rooms are open, so that a small crew still meets. */
export function roomsFor(people) {
  if (people <= 6) return 5;
  if (people <= 9) return 6;
  return people <= 13 ? 8 : ROOMS.length;
}

const at = (x, y) => y * WIDTH + x;

/** The ship with its first `open` rooms; the others are sealed. */
export function createDeck(open) {
  const zone = new Int8Array(WIDTH * HEIGHT).fill(WALL);
  const fill = (x, y, w, h, value) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) zone[at(i, j)] = value;
  };
  for (const [x, y, w, h] of CORRIDORS) fill(x, y, w, h, CORRIDOR);
  const consoles = [];
  ROOMS.slice(0, open).forEach(({ x, y, w, h }, room) => {
    fill(x, y, w, h, room);
    if (y < 21) fill(x + 3, y + h, 3, 1, CORRIDOR);
    if (y > 8) fill(x + 3, y - 1, 3, 1, CORRIDOR);
    if (x === 2 || x === 25) fill(x + w, y + 3, 1, 2, CORRIDOR);
    if (x === 15 || x === 38) fill(x - 1, y + 3, 1, 2, CORRIDOR);
    if (room === 0) return;
    for (const [dx, bottom] of [[1, false], [w - 2, false], [1, true], [w - 2, true]]) {
      const cy = bottom ? y + h - 1 : y;
      consoles.push({ room, x: x + dx, y: cy, spot: at(x + dx, bottom ? cy - 1 : cy + 1) });
    }
  });
  const floor = Uint8Array.from(zone, (z) => (z === WALL ? 0 : 1));
  for (const c of consoles) floor[at(c.x, c.y)] = 0;
  return { open, zone, floor, consoles };
}

const free = (deck, x, y) => deck.floor[at(Math.floor(x), Math.floor(y))] === 1;
const fits = (deck, x, y) => free(deck, x - RADIUS, y - RADIUS) && free(deck, x + RADIUS, y - RADIUS)
  && free(deck, x - RADIUS, y + RADIUS) && free(deck, x + RADIUS, y + RADIUS);

/** Moves `body` along the heading, sliding along walls. */
export function walk(deck, body, hx, hy, seconds) {
  const length = Math.max(1, Math.hypot(hx, hy));
  const x = body.x + (hx / length) * SPEED * seconds;
  const y = body.y + (hy / length) * SPEED * seconds;
  if (fits(deck, x, body.y)) body.x = x;
  if (fits(deck, body.x, y)) body.y = y;
}

export const zoneAt = (deck, x, y) => deck.zone[at(Math.floor(x), Math.floor(y))] ?? WALL;

/** Whether somebody at a sees b. In a lit room, one sees the whole room. */
export function sees(deck, a, b, dark) {
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  if (distance > (dark ? DARK_SIGHT : SIGHT)) return false;
  const zone = zoneAt(deck, a.x, a.y);
  if (zone >= 0 && zone === zoneAt(deck, b.x, b.y)) return true;
  const steps = Math.ceil(distance * 3);
  for (let i = 1; i < steps; i++) {
    if (zoneAt(deck, a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps) === WALL) return false;
  }
  return true;
}

/** The console within reach, or -1. */
export function consoleNear(deck, { x, y }) {
  let best = -1;
  let nearest = REACH;
  deck.consoles.forEach((c, i) => {
    const distance = Math.hypot(c.x + 0.5 - x, c.y + 0.5 - y);
    if (distance < nearest && zoneAt(deck, x, y) === c.room) { best = i; nearest = distance; }
  });
  return best;
}

/** Steps to a tile from everywhere, for finding the way. */
export function distancesTo(deck, target) {
  const steps = new Int16Array(WIDTH * HEIGHT).fill(-1);
  steps[target] = 0;
  const queue = [target];
  for (const tile of queue) {
    for (const next of [tile - 1, tile + 1, tile - WIDTH, tile + WIDTH]) {
      if (deck.floor[next] !== 1 || steps[next] >= 0) continue;
      steps[next] = steps[tile] + 1;
      queue.push(next);
    }
  }
  return steps;
}
