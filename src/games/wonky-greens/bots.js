import { FIELD } from '../../../public/games/wonky-greens/courses.js';
import { BALL, canShoot, createBall, onFloor, shoot, stepBalls } from '../../../public/games/wonky-greens/sim.js';

const CELL = 20;
const COLS = FIELD.w / CELL;
const ROWS = FIELD.h / CELL;
const LONGEST_ROLL = 360; // ticks that a bot thinks ahead
const fields = new WeakMap();

/** How far it is from every part of a course to the hole, around the walls. */
export function distances(course) {
  if (!fields.has(course)) fields.set(course, measure(course));
  return fields.get(course);
}

const cellOf = ({ x, y }) => Math.floor(y / CELL) * COLS + Math.floor(x / CELL);

function measure(course) {
  const apart = (w, x, y) => {
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const t = Math.min(1, Math.max(0, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - w.x1 - dx * t, y - w.y1 - dy * t);
  };
  const free = Array.from({ length: COLS * ROWS }, (_, i) => {
    const x = ((i % COLS) + 0.5) * CELL;
    const y = (Math.floor(i / COLS) + 0.5) * CELL;
    return onFloor(course, x, y)
      && course.walls.every((w) => apart(w, x, y) > w.r + BALL)
      && [...course.bumpers, ...course.planets].every((b) => Math.hypot(x - b.x, y - b.y) > b.r + BALL)
      && !course.zones.some((z) => z.kind === 'water' && (z.r
        ? Math.hypot(x - z.x, y - z.y) < z.r
        : x > z.x && y > z.y && x < z.x + z.w && y < z.y + z.h));
  });
  const far = new Array(COLS * ROWS).fill(Infinity);
  const tunnels = new Map(course.portals.map((p, i) => [cellOf(p), cellOf(course.portals[i ^ 1])]));
  const queue = [cellOf(course.hole)];
  far[queue[0]] = 0;
  for (let at = 0; at < queue.length; at++) { // cells may be visited again, by a shorter way
    const cell = queue[at];
    const offer = (next, cost) => {
      if (!free[next] || far[cell] + cost >= far[next]) return;
      far[next] = far[cell] + cost;
      queue.push(next);
    };
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) offer(cell + dy * COLS + dx, CELL * Math.hypot(dx, dy));
    if (tunnels.has(cell)) offer(tunnels.get(cell), CELL);
  }
  return far;
}

export function distanceFrom(course, ball) {
  const far = distances(course);
  const cell = cellOf(ball);
  if (far[cell] < Infinity) return far[cell];
  const near = [-1, 1, -COLS, COLS, -COLS - 1, -COLS + 1, COLS - 1, COLS + 1].map((d) => far[cell + d] ?? Infinity);
  const best = Math.min(...near) + CELL;
  return best < Infinity ? best : 5000;
}

/** Where a shot would end if nobody else were there, as a price: less is better. */
export function tryShot(course, ball, angle, power, tick) {
  const probe = { ...createBall(course), x: ball.x, y: ball.y, homeX: ball.x, homeY: ball.y, warp: ball.warp };
  shoot(probe, angle, power);
  let n = 0;
  while (n < LONGEST_ROLL && !probe.sunk && !probe.wet && !canShoot(probe)) stepBalls(course, [probe], tick + n++, undefined, 2);
  if (probe.sunk) return n / 100 - 1000;
  if (probe.wet) return distanceFrom(course, ball) + 600;
  return distanceFrom(course, probe);
}

/** Tries out shots, one at a time, and takes the best one with a shaky hand. */
export class Caddie {
  constructor(random = Math.random) {
    this.random = random;
    this.shake = 0.012 + random() * 0.05;
    this.patience = 14 + Math.floor(random() * 26);
    this.start();
  }

  start() {
    this.tries = 0;
    this.best = null;
  }

  /** One more idea. Returns a shot { a, p } once the bot has made up its mind. */
  think(course, ball, tick) {
    const { random } = this;
    const direct = Math.atan2(course.hole.y - ball.y, course.hole.x - ball.x);
    const near = Math.hypot(course.hole.y - ball.y, course.hole.x - ball.x);
    const a = this.tries % 4 === 0 ? direct + (random() - 0.5) * 0.12 : random() * Math.PI * 2;
    const p = this.tries % 4 === 0 ? Math.min(1, near / 1300 + 0.12 + random() * 0.25) : 0.25 + random() * 0.75;
    const price = tryShot(course, ball, a, p, tick);
    if (!this.best || price < this.best.price) this.best = { a, p, price };
    if (++this.tries < this.patience) return null;
    const shaky = () => (random() + random() - 1) * this.shake;
    const shot = { a: this.best.a + shaky(), p: this.best.p * (1 + shaky()) };
    this.start();
    return shot;
  }
}
