import { courses } from '../../../public/games/wonky-greens/courses.js';
import { TICKS, canShoot, createBall, pack, shoot, stepBalls } from '../../../public/games/wonky-greens/sim.js';
import { MOST_STROKES, pointsFor } from '../../../public/games/wonky-greens/rules.js';
import { Caddie } from './bots.js';

const STEP_MS = 50;
const TICKS_PER_STEP = (TICKS * STEP_MS) / 1000;
const seconds = (n) => (n * 1000) / STEP_MS;
const INTRO = seconds(4);
const RESULTS = seconds(8);
const BOTS_ALONE = seconds(8); // time for the bots once all people are done
const LAST_ROLL = seconds(4); // time for balls still rolling when the clock runs out
const STATE_EVERY = 2;
const ASLEEP_AFTER = 10; // steps a resting ball is still sent
const EARLY_SHOT = seconds(0.4);
const IDEAS_PER_STEP = 5;

/**
 * One match of Wonky Greens: everybody plays the same hole at the same time.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class WonkyGreens {
  static id = 'wonky-greens';
  static title = 'Wonky Greens';
  static minPlayers = 2;
  static bots = true;
  static defaults = { holes: 6, seconds: 60 };

  static cleanOptions(options) {
    const { holes, seconds: time } = WonkyGreens.defaults;
    return {
      holes: [3, 6, 9].includes(options?.holes) ? options.holes : holes,
      seconds: [45, 60, 90].includes(options?.seconds) ? options.seconds : time,
    };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players;
    this.options = options;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.scores = new Map();
    // A short match takes an even spread, from easy to hard.
    const gap = courses.length / options.holes;
    const from = Math.floor(random() * gap);
    this.round = Array.from({ length: options.holes }, (_, i) => from + i * gap);
    this.played = 0;
    this.#startHole();
  }

  #startHole() {
    this.number = this.round[this.played++];
    this.course = courses[this.number];
    this.phase = 'intro';
    this.left = INTRO;
    this.tick = 0;
    this.steps = 0;
    this.arrived = 0;
    this.table = null;
    this.seats = [];
    this.balls = [];
    for (const p of this.players()) this.#seat(p);
    this.broadcast(this.#sync());
  }

  #seat({ id, bot }) {
    if (!this.scores.has(id)) this.scores.set(id, 0);
    this.seats.push({
      id, bot, strokes: 0, done: false, place: 0, waiting: null, quiet: 0,
      caddie: bot ? new Caddie(this.random) : null, pause: bot ? seconds(this.random() * 2.5) : 0,
    });
    this.balls.push(createBall(this.course));
  }

  // The complete state: starts every hole and brings latecomers up to date.
  #sync() {
    return {
      k: 'sync',
      course: this.number,
      hole: this.played,
      holes: this.round.length,
      phase: this.phase,
      ms: Math.max(0, this.left) * STEP_MS,
      n: this.tick,
      seats: this.seats.map((s) => [s.id, s.strokes, s.done ? 1 : 0, s.place]),
      balls: this.balls.flatMap((b, i) => pack(i, b)),
      scores: Object.fromEntries(this.scores),
      table: this.table,
    };
  }

  step() {
    this.left--;
    if (this.phase === 'results') {
      if (this.left > 0) return;
      if (this.played < this.round.length && this.players().length) this.#startHole();
      else this.finish(this.#standings());
      return;
    }
    if (this.phase === 'intro') {
      this.tick += TICKS_PER_STEP;
      if (this.left > 0) return;
      this.phase = 'play';
      this.left = seconds(this.options.seconds);
      this.broadcast({ k: 'go', ms: this.left * STEP_MS, n: this.tick });
      return;
    }

    this.steps++;
    this.#shots();
    for (let i = 0; i < TICKS_PER_STEP; i++) this.#moveOn();
    this.balls.forEach((ball, i) => {
      const seat = this.seats[i];
      if (!seat.done && !ball.gone && seat.strokes >= MOST_STROKES && canShoot(ball)) this.#done(i, false);
    });
    this.#tell();
    this.#checkEnd();
  }

  #moveOn() {
    const events = [];
    stepBalls(this.course, this.balls, this.tick++, (kind, ball) => {
      if (kind === 'sunk' || kind === 'splash') events.push([kind, this.balls.indexOf(ball)]);
    });
    for (const [kind, i] of events) {
      if (kind === 'sunk') this.#done(i, true);
      // Whoever was pushed into the water by somebody else pays nothing.
      else if (this.balls[i].own) this.#count(i, 'wet');
    }
  }

  #count(i, why) {
    const seat = this.seats[i];
    seat.strokes = Math.min(MOST_STROKES, seat.strokes + 1);
    this.broadcast({ k: 'stroke', i, s: seat.strokes, why });
  }

  #done(i, sunk) {
    const seat = this.seats[i];
    if (seat.done) return;
    seat.done = true;
    seat.place = sunk ? ++this.arrived : 0;
    if (!sunk) this.balls[i].gone = true;
    this.broadcast({ k: 'done', i, s: seat.strokes, place: seat.place });
  }

  #shots() {
    let ideas = IDEAS_PER_STEP;
    const first = this.steps % this.seats.length || 0; // so that all bots get their turn
    for (let n = 0; n < this.seats.length; n++) {
      const i = (first + n) % this.seats.length;
      const seat = this.seats[i];
      const ball = this.balls[i];
      if (seat.done || ball.gone || this.overtime) continue;
      if (seat.waiting && --seat.waiting.steps <= 0) seat.waiting = null;
      if (!canShoot(ball) || seat.strokes >= MOST_STROKES) continue;
      if (seat.bot) {
        if (seat.pause > 0) { seat.pause--; continue; }
        if (ideas-- <= 0) continue;
        seat.waiting = seat.caddie.think(this.course, ball, this.tick);
        if (seat.waiting) seat.pause = seconds(0.3 + this.random());
      }
      if (!seat.waiting) continue;
      shoot(ball, seat.waiting.a, seat.waiting.p);
      seat.waiting = null;
      this.#count(i, 'hit');
      this.sendNow = true;
    }
  }

  // Balls that move, and for a moment those that have just come to rest.
  #tell() {
    if (!this.sendNow && this.steps % STATE_EVERY) return;
    this.sendNow = false;
    const b = this.balls.flatMap((ball, i) => {
      const seat = this.seats[i];
      seat.quiet = canShoot(ball) || ball.sunk || ball.gone ? seat.quiet + 1 : 0;
      return seat.quiet > ASLEEP_AFTER ? [] : pack(i, ball);
    });
    this.broadcast({ k: 's', n: this.tick, b });
  }

  #checkEnd() {
    const here = new Set(this.players().map((p) => p.id));
    const playing = this.seats.filter((s, i) => !s.done && !this.balls[i].gone && here.has(s.id));
    const people = this.seats.some((s) => !s.bot && here.has(s.id));
    if (!playing.length) return this.#endHole();
    if (people && playing.every((s) => s.bot) && this.left > BOTS_ALONE) {
      this.left = BOTS_ALONE;
      this.broadcast({ k: 'left', ms: this.left * STEP_MS });
    }
    if (this.left > 0) return;
    // No new shots, but what is rolling may still drop in.
    this.overtime ||= this.left + LAST_ROLL;
    const rolling = this.balls.some((b, i) => !this.seats[i].done && !b.gone && !canShoot(b));
    if (!rolling || this.left <= -LAST_ROLL) this.#endHole();
  }

  #endHole() {
    this.table = this.seats
      .map(({ id, strokes, place }) => ({ id, strokes, place, points: pointsFor(strokes, place) }))
      .filter(({ id }) => this.scores.has(id))
      .sort((a, b) => b.points - a.points || (a.place || 99) - (b.place || 99));
    for (const { id, points } of this.table) this.scores.set(id, this.scores.get(id) + points);
    this.overtime = 0;
    this.phase = 'results';
    this.left = RESULTS;
    this.broadcast({ k: 'over', table: this.table, scores: Object.fromEntries(this.scores), ms: RESULTS * STEP_MS });
  }

  #standings() {
    return [...this.scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
  }

  onInput(playerId, { a, p }) {
    const i = this.seats.findIndex((s) => s.id === playerId);
    if (i < 0 || this.phase !== 'play' || !Number.isFinite(a) || !Number.isFinite(p) || p <= 0 || p > 1) return;
    // The ball may come to rest here a moment later than on that screen.
    this.seats[i].waiting = { a: a % (Math.PI * 2), p, steps: EARLY_SHOT };
  }

  /** Somebody joined or came back. Newcomers may still play this hole. */
  onPlayerConnected(playerId) {
    const known = this.seats.some((s) => s.id === playerId);
    const player = this.players().find((p) => p.id === playerId);
    if (!known && player && this.phase !== 'results') {
      this.#seat(player);
      this.broadcast({ k: 'join', id: playerId });
    }
    this.sendTo(playerId, this.#sync());
  }

  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  onPlayerRemoved(playerId) {
    this.scores.delete(playerId);
    const i = this.seats.findIndex((s) => s.id === playerId);
    if (i < 0) return;
    this.balls[i].gone = true;
    this.seats[i].quiet = 0;
  }
}

