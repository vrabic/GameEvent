// Pure rules of Comet Run: a grid, riders that leave trails, collisions.
// No timers and no networking, so it runs the same on the server and in tests.

export const DX = [0, 1, 0, -1]; // up, right, down, left
export const DY = [-1, 0, 1, 0];

export const BOOST_CHARGES = 3;
export const BOOST_TICKS = 14;
const MAX_QUEUED_TURNS = 3;

export function arenaSize(riderCount) {
  if (riderCount <= 4) return { w: 72, h: 40 };
  if (riderCount <= 8) return { w: 104, h: 58 };
  if (riderCount <= 14) return { w: 136, h: 76 };
  return { w: 168, h: 94 };
}

export class Arena {
  /**
   * @param {number} count number of riders
   * @param {{random?: () => number, shrinkAfter?: number, shrinkEvery?: number, w?: number, h?: number}} options
   *   shrinkAfter and shrinkEvery are in ticks.
   */
  constructor(count, { random = Math.random, shrinkAfter = 525, shrinkEvery = 10, w, h } = {}) {
    const size = arenaSize(count);
    this.w = w ?? size.w;
    this.h = h ?? size.h;
    this.shrinkAfter = shrinkAfter;
    this.shrinkEvery = shrinkEvery;
    this.tick = 0;
    this.inset = 0; // how many outer rings the closing wall has taken
    this.cells = new Uint8Array(this.w * this.h); // 0 = free, otherwise rider index + 1
    this.riders = this.#spawn(count, random);
    for (const r of this.riders) this.cells[this.#at(r.x, r.y)] = r.index + 1;
  }

  // Riders start on an ellipse, facing inwards, in random order.
  #spawn(count, random) {
    const slots = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const turn = random() * Math.PI * 2;
    return slots.map((slot, index) => {
      const angle = turn + (slot / count) * Math.PI * 2;
      const x = Math.round(this.w / 2 + Math.cos(angle) * this.w * 0.38);
      const y = Math.round(this.h / 2 + Math.sin(angle) * this.h * 0.38);
      const horizontal = Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle));
      const dir = horizontal ? (Math.cos(angle) > 0 ? 3 : 1) : Math.sin(angle) > 0 ? 0 : 2;
      return {
        index, x, y, dir,
        turns: [],
        alive: true,
        diedAt: null,
        charges: BOOST_CHARGES,
        boostLeft: 0,
        trail: [x, y], // every visited cell, flat
      };
    });
  }

  #at(x, y) { return y * this.w + x; }

  isFree(x, y) {
    const i = this.inset;
    return x >= i && y >= i && x < this.w - i && y < this.h - i && this.cells[this.#at(x, y)] === 0;
  }

  /** Queue a turn. Reversing or repeating the current heading is ignored. */
  turn(index, dir) {
    const r = this.riders[index];
    if (!r?.alive || !Number.isInteger(dir) || dir < 0 || dir > 3) return;
    const heading = r.turns.length ? r.turns[r.turns.length - 1] : r.dir;
    if ((dir - heading) % 2 === 0 || r.turns.length >= MAX_QUEUED_TURNS) return;
    r.turns.push(dir);
  }

  /** Start a boost (two cells per tick). Returns true if one started. */
  boost(index) {
    const r = this.riders[index];
    if (!r?.alive || r.charges === 0 || r.boostLeft > 0) return false;
    r.charges--;
    r.boostLeft = BOOST_TICKS;
    return true;
  }

  get alive() { return this.riders.filter((r) => r.alive); }

  /** Advance one tick. Returns the moves in order, and who crashed. */
  step() {
    this.tick++;
    const moves = [];
    const dead = [];

    if (this.tick >= this.shrinkAfter && (this.tick - this.shrinkAfter) % this.shrinkEvery === 0) {
      this.inset++;
      for (const r of this.alive) if (this.#insideWall(r.x, r.y)) this.#kill(r, dead);
    }

    this.#advance(this.alive, moves, dead);
    this.#advance(this.alive.filter((r) => r.boostLeft > 0), moves, dead);
    for (const r of this.riders) if (r.boostLeft > 0) r.boostLeft--;

    // Trails of crashed riders vanish only after everyone has moved, so a
    // trail still stops others during the tick in which its owner crashes.
    for (const index of dead) {
      const { trail } = this.riders[index];
      for (let i = 0; i < trail.length; i += 2) this.cells[this.#at(trail[i], trail[i + 1])] = 0;
    }
    return { moves, dead };
  }

  #insideWall(x, y) {
    const i = this.inset;
    return x < i || y < i || x >= this.w - i || y >= this.h - i;
  }

  #kill(r, dead) {
    r.alive = false;
    r.diedAt = this.tick;
    dead.push(r.index);
  }

  // Everyone in the group moves one cell at the same moment.
  #advance(group, moves, dead) {
    const claims = new Map();
    for (const r of group) {
      if (r.turns.length) r.dir = r.turns.shift();
      r.nx = r.x + DX[r.dir];
      r.ny = r.y + DY[r.dir];
      const key = this.#at(r.nx, r.ny);
      claims.set(key, (claims.get(key) ?? 0) + 1);
    }
    const crashed = group.filter((r) => !this.isFree(r.nx, r.ny) || claims.get(this.#at(r.nx, r.ny)) > 1);
    for (const r of group) {
      if (crashed.includes(r)) { this.#kill(r, dead); continue; }
      r.x = r.nx;
      r.y = r.ny;
      this.cells[this.#at(r.x, r.y)] = r.index + 1;
      r.trail.push(r.x, r.y);
      moves.push(r.index, r.x, r.y);
    }
  }
}
