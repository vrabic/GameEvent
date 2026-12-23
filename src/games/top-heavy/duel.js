import {
  COUNTDOWN, HAUNT_EVERY, H, MOST_AT_ONCE, RAIN_EVERY, RAIN_START, W, WARNING,
  createBoard, createSequence, dropBallast, fallTicks, fits, place, randomFrom, restRow, secs, spawnOf,
} from '../../../public/games/top-heavy/rules.js';

const PATIENCE = secs(4); // on top of the time a block needs to fall by itself
const SEEN_EVERY = 4; // ticks between reports of where the falling blocks are

/**
 * One round: a field per player and the ballast that flies between them.
 * Players are named by their slot, the index in `ids`.
 */
export class Duel {
  #changes = {};

  constructor(ids, { seed, isBot = () => false }) {
    this.ids = ids;
    this.seed = seed;
    this.random = randomFrom(seed ^ 0x5bd1e995);
    this.sequence = createSequence(seed);
    this.time = 0;
    this.rainSince = RAIN_START;
    this.raindrops = 0;
    this.players = ids.map((id, slot) => ({
      id, slot, bot: isBot(id), alive: true, board: createBoard(), n: 0, queue: [], aim: null, hitBy: null,
      kos: 0, sent: 0, place: 0, seen: null, seenChanged: false, hauntAt: 0, since: COUNTDOWN,
    }));
    this.finished = false;
  }

  get living() { return this.players.filter((p) => p.alive); }
  find(id) { return this.players[this.ids.indexOf(id)]; }

  tick() {
    if (this.finished) return;
    this.time++;
    if (this.time < COUNTDOWN) return;
    // Nobody waits long for bots that play among themselves.
    if (this.rainSince > this.time && !this.living.some((p) => !p.bot)) this.#startRain();
    if (this.time >= this.rainSince && (this.time - this.rainSince) % RAIN_EVERY === 0) {
      this.raindrops++;
      if (this.raindrops === 1) this.#note('rain', this.time);
      for (const p of this.living) this.#queue(p, this.raindrops, null);
    }
    // Somebody whose browser says nothing still has to play.
    for (const p of this.living) {
      const allowed = H * fallTicks(p.since) + PATIENCE;
      if (this.time - p.since > allowed) this.#land(p, ...(p.seen ?? this.#entry(p)));
    }
    this.#checkEnd();
  }

  #startRain() { this.rainSince = this.time + 1; }

  #entry(p) {
    const { turn, x, y } = spawnOf(this.sequence(p.n));
    return [turn, x, y];
  }

  input(id, input) {
    const p = this.find(id);
    if (!p || this.finished || this.time < COUNTDOWN) return;
    if (input.aim !== undefined) this.#aim(p, input.aim);
    if (input.haunt !== undefined) this.#haunt(p, input.haunt);
    if (p.alive && validSpot(input.at) && input.at[0] === p.n) {
      p.seen = input.at.slice(1);
      p.seenChanged = true;
    }
    if (p.alive && validSpot(input.place) && input.place[0] === p.n) {
      const [, turn, x, y] = input.place;
      this.#land(p, turn, x, y);
      this.#checkEnd();
    }
  }

  #land(p, turn, x, y) {
    const kind = this.sequence(p.n);
    let row = restRow(p.board, kind, turn, x, y);
    if (row === null) { // no room there at all, or outside the field
      [turn, x, y] = this.#entry(p);
      row = restRow(p.board, kind, turn, x, y);
    }
    const n = p.n++;
    p.since = this.time;
    p.seen = null;
    const { rows, power } = place(p.board, kind, turn, x, row);
    const landed = { s: p.slot, n, p: [turn, x, row] };
    let left = power;
    while (left && p.queue.length) { // first against what is on its way here
      const first = p.queue[0];
      const gone = Math.min(left, first.cells);
      left -= gone;
      first.cells -= gone;
      if (!first.cells) p.queue.shift();
      this.#note('queues', p.slot);
    }
    if (left) {
      const target = this.#targetOf(p);
      if (target) {
        this.#queue(target, left, p.slot);
        p.sent += left;
        landed.hit = [target.slot, left];
      }
    }
    if (!rows) {
      const columns = this.#arriving(p);
      if (columns.length) {
        landed.b = columns;
        dropBallast(p.board, columns);
      }
    }
    this.#push('lands', landed);
    const next = spawnOf(this.sequence(p.n));
    if (!fits(p.board, this.sequence(p.n), next.turn, next.x, next.y)) this.#out(p);
  }

  /** What falls now: the column of each cell. */
  #arriving(p) {
    let cells = 0;
    while (cells < MOST_AT_ONCE && p.queue[0]?.at <= this.time) {
      const first = p.queue[0];
      const taken = Math.min(MOST_AT_ONCE - cells, first.cells);
      cells += taken;
      first.cells -= taken;
      if (first.from !== null) p.hitBy = first.from;
      if (!first.cells) p.queue.shift();
    }
    if (cells) this.#note('queues', p.slot);
    // It comes as a heap on neighbouring columns: a flat layer would do no harm.
    const width = Math.ceil(cells / 3);
    const left = Math.floor(this.random() * (W - width + 1));
    const columns = Array.from({ length: cells }, (_, i) => left + (i % width));
    return columns;
  }

  #queue(p, cells, from) {
    p.queue.push({ cells, at: this.time + WARNING, from });
    this.#note('queues', p.slot);
  }

  #targetOf(p) {
    const chosen = this.players[p.aim];
    if (chosen?.alive) return chosen;
    const others = this.living.filter((o) => o !== p);
    return others[Math.floor(this.random() * others.length)];
  }

  #aim(p, slot) {
    const target = this.players[slot];
    const aim = Number.isInteger(slot) && target?.alive && target !== p ? slot : null;
    if (!p.alive || aim === p.aim) return;
    p.aim = aim;
    this.#push('aims', [p.slot, aim]);
  }

  /** Those who are out may drop single blocks on the others. */
  #haunt(p, slot) {
    const target = Number.isInteger(slot) ? this.players[slot] : null;
    if (p.alive || !target?.alive || this.time < p.hauntAt) return;
    p.hauntAt = this.time + HAUNT_EVERY;
    target.queue.push({ cells: 1, at: this.time + secs(0.5), from: null });
    this.#note('queues', target.slot);
    this.#push('haunts', [p.slot, target.slot]);
  }

  #out(p) {
    const living = this.living.length;
    p.alive = false;
    p.place = living;
    p.queue = [];
    p.hauntAt = this.time + secs(3);
    const by = this.players[p.hitBy];
    if (by && by !== p) by.kos++;
    this.#push('outs', [p.slot, by && by !== p ? by.slot : null, living]);
    this.#note('queues', p.slot);
    for (const o of this.players) if (o.aim === p.slot) { o.aim = null; this.#push('aims', [o.slot, null]); }
  }

  #checkEnd() {
    if (this.finished || this.living.length > 1) return;
    for (const p of this.living) p.place = 1;
    this.finished = true;
  }

  remove(id) {
    const p = this.find(id);
    if (!p?.alive || this.finished) return;
    p.hitBy = null;
    this.#out(p);
    this.#checkEnd();
  }

  #push(key, value) { (this.#changes[key] ??= []).push(value); }
  #note(key, value) { key === 'queues' ? (this.#changes.queues ??= new Set()).add(value) : (this.#changes[key] = value); }

  /** What happened since the last call, or null. */
  changes() {
    const { queues, ...rest } = this.#changes;
    this.#changes = {};
    if (queues) rest.queues = [...queues].map((slot) => [slot, queueOf(this.players[slot])]);
    if (this.time % SEEN_EVERY === 0) {
      const seen = this.players.filter((p) => p.alive && p.seen && p.seenChanged).map((p) => [p.slot, p.n, ...p.seen]);
      for (const p of this.players) p.seenChanged = false;
      if (seen.length) rest.seen = seen;
    }
    return Object.keys(rest).length ? { time: this.time, ...rest } : null;
  }

  /** The complete round, for somebody who has seen nothing of it. */
  complete() {
    return {
      time: this.time, seed: this.seed, ids: this.ids, rain: this.raindrops ? this.rainSince : null,
      players: this.players.map((p) => ({
        alive: p.alive, n: p.n, kos: p.kos, aim: p.aim, queue: queueOf(p), next: p.board.next, cells: p.board.cells,
        haunt: p.hauntAt,
      })),
    };
  }

  standings() {
    return this.players
      .map(({ id, alive, kos, sent, place: rank }) => ({ id, alive, kos, sent, place: rank, outlasted: this.players.length - rank }))
      .sort((a, b) => a.place - b.place);
  }
}

const queueOf = (p) => p.queue.map(({ cells, at, from }) => [cells, at, from]);

/** [number of the block, turn, x, y], as sent by a browser. */
function validSpot(spot) {
  return Array.isArray(spot) && spot.length === 4 && spot.every(Number.isInteger)
    && spot[1] >= 0 && spot[1] < 4 && Math.abs(spot[2]) <= W && Math.abs(spot[3]) <= H;
}
