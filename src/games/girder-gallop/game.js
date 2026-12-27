import { buildCourse, drawSections } from '../../../public/games/girder-gallop/course.js';
import { ALL_KEYS, TICKS_PER_SECOND, createRunner, packRunner, step } from '../../../public/games/girder-gallop/sim.js';
import { Pacer } from './bots.js';

const ticks = (seconds) => Math.round(seconds * TICKS_PER_SECOND);
const TICKS_PER_STEP = 3;
const COUNTDOWN = ticks(5);
const AFTER_FIRST = ticks(45); // time for the rest once the winner is home
const LONGEST_PER_SECTION = ticks(30);
const RESULTS = ticks(9);
const SNAPSHOT_EVERY = 2; // steps
const MAX_LAG = ticks(1.5); // later than this, the runner moves on without its keys
const MAX_LEAD = ticks(0.5); // a browser's clock can be a little ahead
const MAX_QUEUE = 200;
const PODIUM = [3, 2, 1];
const AFTER_A_FALL = ['Checkpoint', 'Start'];

/**
 * One match of Girder Gallop: several races over changing building sites.
 *
 * Nobody can touch anybody else, so every runner lives in the time of its own
 * browser: the browser says which keys were held up to which tick, and the
 * server runs exactly these ticks a moment later. A long way to the server
 * therefore costs neither a jump nor a place, since the ticks decide.
 */
export class GirderGallop {
  static id = 'girder-gallop';
  static title = 'Girder Gallop';
  static minPlayers = 2;
  static bots = true;
  static defaults = { races: 3, length: 6, fall: 'Checkpoint' };

  static cleanOptions(options) {
    const { races, length, fall } = GirderGallop.defaults;
    return {
      races: [1, 3, 5].includes(options?.races) ? options.races : races,
      length: [4, 6, 8].includes(options?.length) ? options.length : length,
      fall: AFTER_A_FALL.includes(options?.fall) ? options.fall : fall,
    };
  }

  stepMs = (1000 * TICKS_PER_STEP) / TICKS_PER_SECOND;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players; // () => current players of the room
    this.races = options.races;
    this.length = options.length;
    this.fromStart = options.fall === 'Start';
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.race = 0;
    this.scores = new Map();
    this.list = [];
    this.#startRace();
  }

  #startRace() {
    this.race++;
    this.list = drawSections(this.race, this.races, this.length, this.random, this.list);
    this.course = buildCourse(this.list, this.fromStart);
    this.phase = 'countdown';
    this.tick = 0;
    this.steps = 0;
    this.ticksLeft = COUNTDOWN;
    this.over = null;
    this.seats = this.players().map((p) => this.#seat(p));
    this.broadcast(this.#sync());
  }

  #seat({ id, bot }) {
    if (!this.scores.has(id)) this.scores.set(id, 0);
    return {
      id, bot, gone: false,
      runner: createRunner(this.course),
      tick: this.tick, // how far this runner has got in time
      told: this.tick, // up to where its keys are known
      held: 0, queue: [], astray: false,
      pacer: bot ? new Pacer(this.random) : null,
    };
  }

  // The complete state of the race. Starts every race, and brings late
  // joiners and reconnecting players up to date.
  #sync() {
    return {
      k: 'sync',
      phase: this.phase,
      ms: (Math.max(0, this.ticksLeft) * 1000) / TICKS_PER_SECOND,
      race: this.race,
      races: this.races,
      list: this.list,
      fromStart: this.fromStart,
      n: this.tick,
      seats: this.seats.map((s) => s.id),
      runners: this.#pack(),
      home: this.seats.flatMap((s, i) => (s.runner.done ? [[i, s.runner.done]] : [])),
      gone: this.seats.flatMap((s, i) => (s.gone ? [i] : [])),
      scores: Object.fromEntries(this.scores),
      over: this.over,
    };
  }

  // Three whole numbers for each runner: x, y, and the rest in bits.
  #pack() {
    return this.seats.flatMap(({ runner: r, tick }) => [
      Math.round(r.x), Math.round(r.y),
      (r.face > 0 ? 1 : 0) + (r.ground >= 0 ? 2 : 0) + (r.dead ? 4 : 0) + (r.stun ? 8 : 0)
        + Math.max(0, Math.min(255, this.tick - tick)) * 16,
    ]);
  }

  step() {
    if (this.phase !== 'racing') {
      this.ticksLeft -= TICKS_PER_STEP;
      if (this.ticksLeft > 0) return;
      if (this.phase === 'countdown') {
        this.phase = 'racing';
        this.ticksLeft = LONGEST_PER_SECTION * this.length;
        this.broadcast({ k: 'go' });
      } else if (this.race < this.races && this.players().length >= GirderGallop.minPlayers) this.#startRace();
      else this.finish(this.#standings());
      return;
    }

    this.tick += TICKS_PER_STEP;
    this.seats.forEach((seat, i) => {
      if (seat.gone) return;
      const wasHome = seat.runner.done;
      this.#advance(seat);
      if (seat.runner.done && !wasHome) this.#home(i);
    });
    this.ticksLeft -= TICKS_PER_STEP;
    if (++this.steps % SNAPSHOT_EVERY === 0) this.broadcast({ k: 's', n: this.tick, r: this.#pack() });
    if (this.ticksLeft <= 0 || !this.#anyoneStillRunning()) this.#endRace();
  }

  #advance(seat) {
    if (seat.bot) {
      while (seat.tick < this.tick) this.#move(seat, seat.pacer.keys(this.course, seat.runner, seat.tick + 1));
      return;
    }
    while (seat.queue.length) {
      const [until, keys, x, y] = seat.queue[0];
      while (seat.tick < until && seat.tick < this.tick + MAX_LEAD) this.#move(seat, keys);
      if (seat.tick < until) break;
      seat.queue.shift();
      // The browser says where it ended up. Should that differ, ours counts.
      const r = seat.runner;
      if (seat.astray || seat.tick > until || Math.abs(r.x - x) > 1 || Math.abs(r.y - y) > 1) {
        seat.astray = false;
        this.sendTo(seat.id, { k: 'fix', n: seat.tick, r: packRunner(r) });
      }
    }
    while (seat.tick < this.tick - MAX_LAG) {
      this.#move(seat, 0);
      seat.astray = true;
    }
  }

  #move(seat, keys) {
    seat.tick++;
    step(this.course, seat.runner, keys, seat.tick);
  }

  #home(i) {
    if (this.seats.filter((s) => s.runner.done).length === 1) this.ticksLeft = Math.min(this.ticksLeft, AFTER_FIRST);
    this.broadcast({ k: 'home', i, n: this.seats[i].runner.done, left: (this.ticksLeft * 1000) / TICKS_PER_SECOND });
  }

  #anyoneStillRunning() {
    const here = new Set(this.players().filter((p) => !p.bot).map((p) => p.id));
    const running = this.seats.filter((s) => !s.gone && !s.runner.done);
    // With no person in the race, the bots finish it among themselves.
    if (!this.seats.some((s) => here.has(s.id))) return running.length > 0;
    return running.some((s) => here.has(s.id));
  }

  // A point for every runner behind you, and 3, 2, 1 more for the podium.
  // Who has not arrived is ranked by the furthest point reached.
  #endRace() {
    const order = this.seats.filter((s) => !s.gone).sort(({ runner: a }, { runner: b }) =>
      (a.done || Infinity) - (b.done || Infinity) || b.best - a.best);
    const same = (a, b) => a.done === b.done && (a.done > 0 || a.best === b.best);
    const table = order.map((s, i) => {
      const place = order.findIndex((o) => same(o.runner, s.runner));
      const points = order.length - 1 - place + (PODIUM[place] ?? 0);
      this.scores.set(s.id, (this.scores.get(s.id) ?? 0) + points);
      return { id: s.id, n: s.runner.done, falls: s.runner.falls, points, place: place + 1 };
    });
    this.over = { table };
    this.phase = 'results';
    this.ticksLeft = RESULTS;
    this.broadcast({ k: 'over', table, scores: Object.fromEntries(this.scores), last: this.race >= this.races });
  }

  #standings() {
    return [...this.scores]
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  /** b: the keys held since the last message, up to tick n, which ended at x, y. */
  onInput(playerId, { n, b, x, y }) {
    const seat = this.seats.find((s) => s.id === playerId);
    if (!seat || this.phase !== 'racing') return;
    if (!Number.isSafeInteger(n) || n <= seat.told || n > this.tick + MAX_LEAD * 2) return;
    if (!Number.isInteger(b) || b < 0 || b > ALL_KEYS || !Number.isFinite(x) || !Number.isFinite(y)) return;
    if (seat.queue.length >= MAX_QUEUE) return;
    seat.told = n;
    seat.queue.push([n, b, x, y]);
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    let seat = this.seats.find((s) => s.id === playerId);
    if (!seat && this.phase !== 'results') {
      // Nobody is in anybody's way, so there is no need to wait for the next race.
      seat = this.#seat({ id: playerId, bot: false });
      this.seats.push(seat);
      this.broadcast({ k: 'join', id: playerId });
    }
    if (seat) {
      seat.queue = [];
      if (this.phase === 'racing') {
        while (seat.tick < this.tick) this.#move(seat, 0);
        seat.told = seat.tick;
      }
      seat.astray = false;
    }
    this.sendTo(playerId, { ...this.#sync(), ...(seat && { you: packRunner(seat.runner), at: seat.tick }) });
  }

  /** A big screen that shows the race to a whole room. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  /** A player left for good. Their runner disappears. */
  onPlayerRemoved(playerId) {
    this.scores.delete(playerId);
    const i = this.seats.findIndex((s) => s.id === playerId);
    if (i < 0) return;
    this.seats[i].gone = true;
    this.broadcast({ k: 'gone', i });
  }
}
