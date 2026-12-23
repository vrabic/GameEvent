import { WIDTH, consoleNear, distancesTo } from '../../../public/games/hull-truth/deck.js';

const STEPS_PER_SECOND = 20;

/**
 * Steers one seat. A bot knows what a person in its place would know: the state
 * of the consoles, the reports, and its own role.
 */
export class Bot {
  constructor(game, seat) {
    this.game = game;
    this.seat = seat;
    this.random = game.random;
    this.ways = game.ways; // shared by all bots: console => steps to it
    this.rest();
  }

  /** Called at the start of a shift. */
  rest() {
    this.target = null;
    this.wait = this.#between(0, 1.5);
    this.visited = new Set();
  }

  #between(from, to) {
    return Math.round((from + this.random() * (to - from)) * STEPS_PER_SECOND);
  }

  step() {
    const { game, seat } = this;
    if (seat.work) {
      if (--this.wait <= 0) { game.complete(seat); this.target = null; this.wait = this.#between(0.2, 1.2); }
      return;
    }
    if (--this.wait > 0) { seat.hx = seat.hy = 0; return; }
    if (this.target === null) this.#choose();
    if (consoleNear(game.deck, seat) === this.target && this.#arrived()) {
      seat.hx = seat.hy = 0;
      this.#act();
      return;
    }
    this.#head();
  }

  #choose() {
    const { game, seat } = this;
    const all = game.consoles.map((_, i) => i);
    const taken = new Set(game.bots().filter((b) => b !== this).map((b) => b.target));
    this.rig = seat.role === 'traitor' && game.canRig(seat) && this.random() < 0.7;
    if (this.rig) {
      // Only where others have worked, so that they are on the list as well.
      const covered = all.filter((i) => !game.consoles[i].rig && !taken.has(i)
        && game.lastWorkers(game.deck.consoles[i].room, seat.id).length >= game.listSize);
      if (covered.length) { this.target = this.#nearest(covered); return; }
      this.rig = false;
    }
    const open = all.filter((i) => !taken.has(i) && game.workerAt(i) === undefined);
    const broken = open.filter((i) => game.consoles[i].broken);
    const pool = broken.length ? broken : open;
    this.target = pool.length ? this.#nearest(pool) : Math.floor(this.random() * all.length);
  }

  // The nearest one, with some whim.
  #nearest(pool) {
    const here = this.#tile();
    const cost = (i) => this.#way(i)[here] * (0.6 + this.random());
    return pool.map((i) => [cost(i), i]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
  }

  #way(i) {
    if (!this.ways.has(i)) this.ways.set(i, distancesTo(this.game.deck, this.game.deck.consoles[i].spot));
    return this.ways.get(i);
  }

  #tile() {
    return Math.floor(this.seat.y) * WIDTH + Math.floor(this.seat.x);
  }

  #arrived() {
    return this.#way(this.target)[this.#tile()] === 0;
  }

  #head() {
    const { seat } = this;
    const way = this.#way(this.target);
    let tile = this.#tile();
    // Aim two tiles ahead where the way is straight, else at the next one.
    const next = [tile - 1, tile + 1, tile - WIDTH, tile + WIDTH].filter((t) => way[t] >= 0);
    if (next.length) tile = next.reduce((a, b) => (way[b] < way[a] ? b : a));
    const dx = (tile % WIDTH) + 0.5 - seat.x;
    const dy = Math.floor(tile / WIDTH) + 0.5 - seat.y;
    const length = Math.hypot(dx, dy) || 1;
    seat.hx = dx / length;
    seat.hy = dy / length;
  }

  #act() {
    const { game, seat } = this;
    if (!game.begin(seat, this.target, this.rig)) {
      this.target = null;
      this.wait = this.#between(0.3, 1);
      return;
    }
    this.visited.add(game.deck.consoles[this.target].room);
    this.wait = this.#between(3.5, 6.5);
  }

  /** What this bot thinks of everybody, from the reports alone. */
  #suspicions() {
    const { game, seat } = this;
    const result = new Map(game.seats.filter((s) => game.isFree(s) && s !== seat).map((s) => [s.id, 0]));
    for (const report of game.reports) {
      for (const id of report.who) if (result.has(id)) result.set(id, result.get(id) + 1 / report.who.length);
      if (result.has(report.by)) result.set(report.by, result.get(report.by) - 0.4);
    }
    return result;
  }

  /** Plans what to say and whom to vote for in this meeting. */
  planTalk() {
    const { game, seat } = this;
    const friends = seat.role === 'traitor' ? game.seats.filter((s) => s.role === 'traitor').map((s) => s.id) : [];
    const list = [...this.#suspicions()].filter(([id]) => !friends.includes(id))
      .map(([id, value]) => [id, value, value + this.random() * 0.12]).sort((a, b) => b[2] - a[2]);
    const [top] = list;
    this.vote = top && top[1] >= 0.3 ? top[0] : null;
    this.voteIn = this.#between(9, 22);
    this.speakIn = this.random() < 0.6 ? this.#between(1.5, 12) : -1;
    const rooms = [...this.visited].map((room) => game.roomName(room));
    const count = top ? game.reports.filter((r) => r.who.includes(top[0])).length : 0;
    const mine = game.reports.filter((r) => r.shift === game.shift && r.who.includes(seat.id));
    if (mine.length && this.random() < 0.6) this.line = `I did work in ${game.roomName(mine[0].room)}, but it was fine when I left.`;
    else if (count > 1 && this.vote !== null) this.line = `${game.nameOf(top[0])} is in ${count} reports. That is a lot.`;
    else if (rooms.length) this.line = `I was in ${rooms.slice(-3).join(', then ')}.`;
    else this.line = 'I did not get to any console.';
  }

  talk() {
    if (--this.speakIn === 0) this.game.say(this.seat, this.line);
    if (--this.voteIn === 0) this.game.castVote(this.seat, this.vote);
  }
}
