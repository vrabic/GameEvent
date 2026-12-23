import {
  BLOCKS, H, HIDDEN, TICK_RATE, W, BALLAST, COUNTDOWN,
  createBoard, fallTicks, fits, kindOf, place, restRow, spawnOf,
} from '../../../public/games/top-heavy/rules.js';

/** Computer player. It uses the same input() messages as a person. */
export class Bot {
  constructor(id, random = Math.random) {
    this.id = id;
    this.random = random;
    this.care = 0.2 + random() * 0.75; // how well it plays
    this.pace = 1.5 + random() * 1.3; // seconds per block at the start
    this.n = -1;
  }

  think(duel) {
    const me = duel.find(this.id);
    if (!me?.alive || duel.time < COUNTDOWN) return;
    if (me.n !== this.n) this.#plan(duel, me);
    if (duel.time < this.moveAt) return;

    const { goal } = this;
    const kind = duel.sequence(me.n);
    if (duel.time >= this.landAt) return duel.input(this.id, { place: [me.n, goal.turn, goal.x, this.y] });
    this.moveAt = duel.time + this.beat;
    // Turn first, then walk over, one column at a time.
    const turn = this.turn === goal.turn ? this.turn : (this.turn + 1) % 4;
    const x = this.x + (this.turn === goal.turn ? Math.sign(goal.x - this.x) : 0);
    if (fits(me.board, kind, turn, x, this.y)) [this.turn, this.x] = [turn, x];
    const row = Math.min(this.y + 1, spawnOf(kind).y + Math.floor((duel.time - this.start) / fallTicks(duel.time)));
    if (row > this.y && fits(me.board, kind, this.turn, this.x, row)) this.y = row;
    duel.input(this.id, { at: [me.n, this.turn, this.x, this.y] });
  }

  #plan(duel, me) {
    const kind = duel.sequence(me.n);
    this.n = me.n;
    Object.assign(this, spawnOf(kind));
    this.start = duel.time;
    const seconds = Math.max(0.55, this.pace * 0.996 ** (duel.time / TICK_RATE)) * (0.7 + this.random() * 0.6);
    this.landAt = duel.time + Math.round(seconds * TICK_RATE);
    this.beat = Math.max(1, Math.round((seconds * TICK_RATE) / 9));
    this.moveAt = duel.time + this.beat;
    this.goal = this.#best(me.board, kind);
    if (this.random() < 0.06) {
      const back = me.hitBy !== null && duel.players[me.hitBy].alive && this.random() < 0.5;
      duel.input(this.id, { aim: back ? me.hitBy : null });
    }
  }

  #best(board, kind) {
    const { y } = spawnOf(kind);
    let best = null;
    BLOCKS[kind].turns.forEach((_, turn) => {
      for (let x = -2; x < W; x++) {
        if (!fits(board, kind, turn, x, y)) continue;
        const after = createBoard(board);
        const { power, rows } = place(after, kind, turn, x, restRow(board, kind, turn, x, y));
        const score = valueOf(after) + rows * 3 + power * 0.8 + (this.random() - 0.5) * 14 * (1 - this.care);
        if (!best || score > best.score) best = { turn, x, score };
      }
    });
    return best ?? spawnOf(kind);
  }
}

/** The higher, the better: low, even and without holes. */
export function valueOf({ cells }) {
  let value = 0;
  let before = null;
  for (let x = 0; x < W; x++) {
    let top = H;
    for (let y = 0; y < H; y++) {
      const cell = cells[y * W + x];
      if (cell && top === H) top = y;
      if (!cell && top < H) value -= 5;
      if (kindOf(cell) === BALLAST) value -= 0.6;
    }
    const height = H - top;
    value -= height * 0.6 + (height > H - HIDDEN - 5 ? (height - (H - HIDDEN - 5)) * 4 : 0);
    if (before !== null) value -= Math.abs(before - height) * 1.1;
    before = height;
  }
  return value;
}
