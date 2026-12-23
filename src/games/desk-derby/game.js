import { tracks } from '../../../public/games/desk-derby/tracks.js';
import { ALL_KEYS, MAX_NITROS, STEP_MS, createCar, pack, stepWorld } from '../../../public/games/desk-derby/sim.js';
import { Driver } from './bots.js';

const ticks = (seconds) => Math.round((seconds * 1000) / STEP_MS);
const COUNTDOWN = ticks(4);
const AFTER_FIRST = ticks(30); // time for the rest once the winner is home
const LONGEST_LAP = ticks(75);
const RESULTS = ticks(9);
const SNAPSHOT_EVERY = 2;
const MAX_QUEUE = 4;
const IDLE_AFTER = ticks(0.5);
const PODIUM = [3, 2, 1];

/**
 * One match of Desk Derby: several races on changing tables, points added up.
 * See src/games/index.js for the interface that the room expects.
 */
export class DeskDerby {
  static id = 'desk-derby';
  static title = 'Desk Derby';
  static minPlayers = 2;
  static bots = true;
  static defaults = { races: 3, laps: 3 };

  static cleanOptions(options) {
    const { races, laps } = DeskDerby.defaults;
    return {
      races: [1, 3, 6].includes(options?.races) ? options.races : races,
      laps: [2, 3, 5].includes(options?.laps) ? options.laps : laps,
    };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players; // () => current players of the room
    this.races = options.races;
    this.laps = options.laps;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.race = 0;
    this.scores = new Map();
    this.firstTable = Math.floor(random() * tracks.length);
    this.#startRace();
  }

  #startRace() {
    this.race++;
    this.table = (this.firstTable + this.race - 1) % tracks.length;
    this.track = tracks[this.table];
    // Whoever has the most points starts at the back; ties are drawn.
    const grid = this.players()
      .map((p) => ({ ...p, score: this.scores.get(p.id) ?? 0, draw: this.random() }))
      .sort((a, b) => a.score - b.score || a.draw - b.draw);
    this.seats = grid.map((p) => ({
      id: p.id, bot: p.bot, driver: new Driver(this.random),
      queue: [], spare: Infinity, held: 0, seq: 0, idle: 0, lap: 0, done: false, time: null,
    }));
    for (const p of grid) if (!this.scores.has(p.id)) this.scores.set(p.id, 0);
    this.cars = grid.map((_, slot) => createCar(this.track, slot));
    this.finished = []; // seat numbers in order of arrival
    this.phase = 'countdown';
    this.tick = 0;
    this.ticksLeft = COUNTDOWN;
    this.over = null;
    this.broadcast(this.#sync());
  }

  // The complete state of the race. Starts every race, and brings late
  // joiners and reconnecting players up to date.
  #sync() {
    return {
      k: 'sync',
      phase: this.phase,
      ms: Math.max(0, this.ticksLeft) * STEP_MS,
      race: this.race,
      races: this.races,
      laps: this.laps,
      table: this.table,
      n: this.tick,
      seats: this.seats.map((s) => s.id),
      finished: this.finished.map((i) => [i, this.seats[i].time]),
      cars: pack(this.cars),
      scores: Object.fromEntries(this.scores),
      over: this.over,
    };
  }

  step() {
    if (this.phase === 'results') {
      if (--this.ticksLeft > 0) return;
      if (this.race < this.races && this.players().length >= DeskDerby.minPlayers) this.#startRace();
      else this.finish(this.#standings());
      return;
    }
    if (this.phase === 'countdown') {
      if (--this.ticksLeft <= 0) {
        this.phase = 'racing';
        this.ticksLeft = LONGEST_LAP * this.laps;
        this.broadcast({ k: 'go' });
      }
      return;
    }

    this.tick++;
    stepWorld(this.track, this.cars, (car, i) => {
      const seat = this.seats[i];
      const own = this.#nextKeys(seat);
      return seat.bot || seat.done ? seat.driver.keys(this.track, car) : own;
    });
    this.#countLaps();
    // Finished cars drive on, but no longer get in anybody's way.
    this.seats.forEach((s, i) => { if (s.done) this.cars[i].ghost = 60; });

    if (this.tick % SNAPSHOT_EVERY === 0) {
      for (const s of this.seats) if (!s.bot) this.sendTo(s.id, { k: 'ack', q: s.seq });
      this.broadcast({ k: 's', n: this.tick, c: pack(this.cars) });
    }
    if (--this.ticksLeft <= 0 || !this.#anyoneStillRacing()) this.#endRace();
  }

  // One set of keys per tick. A short queue evens out the network. If keys are
  // left over for a whole second, one is skipped to keep the delay small.
  #nextKeys(seat) {
    while (seat.queue.length > MAX_QUEUE) seat.queue.shift();
    const next = seat.queue.shift();
    if (next) {
      seat.seq = next.s;
      seat.held = next.b;
      seat.idle = 0;
    } else if (++seat.idle > IDLE_AFTER) seat.held = 0;
    seat.spare = Math.min(seat.spare, seat.queue.length);
    if (this.tick % ticks(1) === 0) {
      if (seat.spare > 0) seat.queue.shift();
      seat.spare = Infinity;
    }
    return seat.held;
  }

  #countLaps() {
    const { n } = this.track;
    const arrived = [];
    this.seats.forEach((s, i) => {
      const car = this.cars[i];
      if (s.done || car.gone || car.prog < (s.lap + 1) * n) return;
      s.lap++;
      if (s.lap >= this.laps) return arrived.push(i);
      // A nitro for every lap, two for those in the back half of the field.
      const ahead = this.cars.filter((c) => !c.gone && c.prog > car.prog).length;
      const inTheBack = ahead >= this.cars.filter((c) => !c.gone).length / 2;
      car.nitros = Math.min(MAX_NITROS, car.nitros + (inTheBack ? 2 : 1));
    });
    arrived.sort((a, b) => this.cars[b].prog - this.cars[a].prog);
    for (const i of arrived) {
      const seat = this.seats[i];
      seat.done = true;
      seat.time = this.tick * STEP_MS;
      seat.driver.care = 0.7;
      if (!this.finished.length) this.ticksLeft = Math.min(this.ticksLeft, AFTER_FIRST);
      this.finished.push(i);
      this.broadcast({ k: 'home', i, ms: seat.time, left: this.ticksLeft * STEP_MS });
    }
  }

  #anyoneStillRacing() {
    const here = new Set(this.players().filter((p) => !p.bot).map((p) => p.id));
    const racing = this.seats.filter((s, i) => !s.done && !this.cars[i].gone);
    // With no person in the race, the bots finish it among themselves.
    if (!this.seats.some((s) => here.has(s.id))) return racing.length > 0;
    return racing.some((s) => here.has(s.id));
  }

  // A point for every car behind you, and 3, 2, 1 more for the podium.
  // Who has not arrived is ranked by the distance covered.
  #endRace() {
    const rest = this.seats
      .map((_, i) => i)
      .filter((i) => !this.seats[i].done && !this.cars[i].gone)
      .sort((a, b) => this.cars[b].prog - this.cars[a].prog);
    const order = [...this.finished.filter((i) => !this.cars[i].gone), ...rest];
    const table = order.map((i, place) => {
      const { id, time } = this.seats[i];
      const points = order.length - 1 - place + (PODIUM[place] ?? 0);
      this.scores.set(id, (this.scores.get(id) ?? 0) + points);
      return { id, ms: time, points };
    });
    this.over = { table };
    this.phase = 'results';
    this.ticksLeft = RESULTS;
    this.broadcast({
      k: 'over', table, scores: Object.fromEntries(this.scores), ms: RESULTS * STEP_MS, last: this.race >= this.races,
    });
  }

  #standings() {
    return [...this.scores]
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  onInput(playerId, { s, b }) {
    const seat = this.seats.find((x) => x.id === playerId);
    if (!seat || !Number.isSafeInteger(s) || !Number.isInteger(b) || b < 0 || b > ALL_KEYS) return;
    if (seat.queue.length < 30) seat.queue.push({ s, b });
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    this.sendTo(playerId, this.#sync());
  }

  /** A big screen that shows the race to a whole room. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  /** A player left for good. Their car disappears. */
  onPlayerRemoved(playerId) {
    this.scores.delete(playerId);
    const i = this.seats.findIndex((s) => s.id === playerId);
    if (i >= 0) this.cars[i].gone = true;
  }
}
