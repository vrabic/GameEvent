import { W, fits } from './rules.js';

const TIMES = { place: 0, ballast: 260, clear: 260, fall: 190 };
const GLOW = 260;

/** Shows one field: plays what happened step by step, while the rules are already further. */
export class Stage {
  #queue = [];
  #now = null; // the step that is playing
  #glow = new Map(); // cell → when it was put down

  /** speed: how much faster than normal. on: called with each step as it starts. */
  constructor(cells, { speed = 1, on = () => {} } = {}) {
    this.speed = speed;
    this.on = on;
    this.reset(cells);
  }

  reset(cells) {
    this.cells = cells;
    this.#queue = [];
    this.#now = null;
    this.#glow.clear();
  }

  play(steps) {
    this.#queue.push(...steps);
    if (this.#queue.length > 14) this.reset(this.#queue.at(-1).cells); // the page was in the background
  }

  /** Whether rows are clearing. The next block waits for that. */
  get clearing() { return [this.#now, ...this.#queue].some((step) => step?.type === 'clear' || step?.type === 'fall'); }
  get moving() { return this.#now !== null || this.#queue.length > 0 || this.#glow.size > 0; }

  advance(time) {
    for (const [i, at] of this.#glow) if (time - at > GLOW) this.#glow.delete(i);
    for (;;) {
      if (this.#now) {
        const length = TIMES[this.#now.type] / this.speed;
        this.progress = length ? Math.min(1, (time - this.start) / length) : 1;
        if (this.progress < 1) return;
        this.cells = this.#now.cells;
        this.#now = null;
      }
      if (!this.#queue.length) return;
      this.#now = this.#queue.shift();
      this.start = time;
      this.progress = 0;
      if (this.#now.type !== 'clear') this.cells = this.#now.cells;
      this.drops = new Map(this.#now.drops);
      if (this.#now.type === 'place') for (const i of this.#now.at) this.#glow.set(i, time);
      this.on(this.#now);
    }
  }

  /** How many rows above its place a cell is right now. */
  offset(i) {
    const rows = this.#now?.drops && this.drops.get(i);
    return rows ? rows * (1 - this.progress ** 2) : 0;
  }

  /** 0 to 1: how far a row is into being cleared. */
  clearingRow(y) { return this.#now?.type === 'clear' && this.#now.rows.includes(y) ? this.progress : 0; }
  isClearing(y) { return this.#now?.type === 'clear' && this.#now.rows.includes(y); }

  glow(i, time) {
    const at = this.#glow.get(i);
    return at === undefined ? 0 : Math.max(0, 1 - (time - at) / GLOW);
  }
}

/** Which neighbours belong to the same piece: 1 above, 2 right, 4 below, 8 left. */
export function joins(cells, i) {
  const x = i % W;
  const same = (j) => cells[j] === cells[i];
  return (same(i - W) ? 1 : 0) | (x < W - 1 && same(i + 1) ? 2 : 0) | (same(i + W) ? 4 : 0) | (x > 0 && same(i - 1) ? 8 : 0);
}

const KICKS = [[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, -2]];

/** The place a block takes after a quarter turn, shifted a little if it has to be. */
export function turned(board, kind, { turn, x, y }) {
  const next = (turn + 1) % 4;
  const kick = KICKS.find(([dx, dy]) => fits(board, kind, next, x + dx, y + dy));
  return kick ? { turn: next, x: x + kick[0], y: y + kick[1] } : null;
}
