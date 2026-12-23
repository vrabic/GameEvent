import { Attempt, LEVELS, TASKS, shuffled } from '../../../public/games/fluster-five/tasks.js';

const STEP_MS = 50;
const PLAY_MS = 5000;
const GRACE_MS = 600; // what was done in the last moment still arrives
const RESULT_MS = 1900;
const FINAL_MS = 4500;
const LATE_MS = 1200; // how old an action may be when it arrives
const EARLY_MS = 250;
const MAX_TASKS = 40;
const FASTER_EVERY = 4;
const COMEBACK = 4; // tasks in a row that bring somebody back, once per match
const MAX_DRAWS = 3; // tasks in a row that nobody left in the match managed

const PACES = { Relaxed: 1.25, Normal: 1, Frantic: 0.8 };
// Quick to grasp, for the first tasks of a match.
const WARM_UP = ['pump', 'dodge', 'odd', 'stop', 'extreme', 'catch', 'signal', 'switches'];

/** How the n-th task is played (n from 1). */
export function tempo(n, pace = 'Normal') {
  const faster = Math.floor((n - 1) / FASTER_EVERY);
  const factor = PACES[pace] * Math.max(0.58, 1 - faster * 0.08);
  return {
    level: Math.min(LEVELS, Math.floor((n - 1) / 3)),
    play: Math.round(PLAY_MS * factor),
    ready: Math.round((n === 1 ? 2600 : 1700) * Math.max(0.7, factor)),
    faster: n > 1 && (n - 1) % FASTER_EVERY === 0 && factor > PACES[pace] * 0.58,
  };
}

/**
 * One match: the same mini task for everybody, about every five seconds. Who
 * fails loses a life. People without lives keep playing, and can come back once.
 */
export class FlusterFive {
  static id = 'fluster-five';
  static title = 'Fluster Five';
  static minPlayers = 1;
  static bots = true;
  static defaults = { lives: 3, pace: 'Normal' };

  static cleanOptions(options) {
    const { lives, pace } = FlusterFive.defaults;
    return {
      lives: [1, 3, 5].includes(options?.lives) ? options.lives : lives,
      pace: typeof options?.pace === 'string' && Object.hasOwn(PACES, options.pace) ? options.pace : pace,
    };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    Object.assign(this, { players, options, broadcast, sendTo, finish, random });
    this.seats = new Map(); // player id => { lives, streak, back, last, skill, attempt, log }
    this.n = 0;
    this.draws = 0;
    this.bag = [];
    for (const player of players()) this.#seat(player, options.lives);
    this.alone = this.seats.size === 1;
    this.#next();
  }

  // Who comes late has no lives, but can win one like everybody who is out.
  #seat({ id, bot }, lives) {
    this.seats.set(id, { lives, streak: 0, back: false, last: 0, skill: bot ? 0.8 + this.random() * 0.17 : null, attempt: null, log: [] });
  }

  get alive() {
    return [...this.seats.values()].filter((seat) => seat.lives > 0);
  }

  // ---- the course of a task: ready, play, result

  #next() {
    this.n++;
    for (const player of this.players()) if (!this.seats.has(player.id)) this.#seat(player, 0);
    const { level, play, ready, faster } = tempo(this.n, this.options.pace);
    this.id = this.#draw();
    this.play = Math.round(play * (TASKS[this.id].time ?? 1));
    this.ready = ready;
    this.faster = faster;
    this.p = TASKS[this.id].make({ random: this.random, level, play: this.play });
    this.phase = 'play';
    this.clock = -ready; // 0 is the moment the task starts
    this.news = [];
    for (const seat of this.seats.values()) {
      seat.attempt = new Attempt(this.id, this.p, this.play);
      seat.log = [];
      seat.plan = seat.skill === null ? null : this.#planBot(seat.skill, level);
    }
    this.broadcast(this.#task());
  }

  // Every task once before any comes again.
  #draw() {
    if (!this.bag.length) {
      const order = shuffled(this.random, Object.keys(TASKS));
      const first = this.n === 1 ? order.filter((id) => WARM_UP.includes(id)).slice(0, 3) : [];
      this.bag = [...first, ...order.filter((id) => !first.includes(id))];
      if (this.bag[0] === this.id) this.bag.push(this.bag.shift());
    }
    return this.bag.shift();
  }

  // Bots do not solve the tasks, they only have good and bad days.
  #planBot(skill, level) {
    const won = this.random() < skill - level * 0.035;
    const waits = won && TASKS[this.id].end; // nothing to win before the time is up
    const at = this.play * (waits ? 1 : 0.35 + this.random() * 0.55);
    return { won, at: Math.max(at, (this.p.from ?? this.p.go ?? 0) + 300) };
  }

  step() {
    this.clock += STEP_MS;
    if (this.phase !== 'play') {
      if (this.clock < this.wait) return;
      if (this.phase === 'final') this.finish(this.#standings());
      else this.#next();
      return;
    }
    if (this.clock > 0) for (const [id, seat] of this.seats) this.#watch(id, seat);
    if (this.news.length) this.broadcast({ k: 'done', done: this.news.splice(0) });
    const present = new Set(this.players().map((p) => p.id));
    const waiting = [...this.seats].some(([id, seat]) => present.has(id) && seat.attempt.outcome === null);
    if (this.clock >= this.play + GRACE_MS || (this.clock > 0 && !waiting)) this.#judge();
  }

  #watch(id, { attempt, plan }) {
    if (attempt.outcome !== null) return;
    if (plan) { if (this.clock >= Math.min(plan.at, this.play)) attempt.outcome = plan.won; }
    else attempt.advance(this.clock - LATE_MS); // later than that, nothing can change it any more
    if (attempt.outcome !== null) this.news.push([id, Number(attempt.outcome)]);
  }

  #judge() {
    const alive = this.alive;
    for (const seat of this.seats.values()) seat.attempt.end();
    // If nobody still in the match managed it, it was the task's fault.
    const draw = !this.alone && alive.length > 0 && alive.every((seat) => !seat.attempt.outcome);
    this.draws = draw ? this.draws + 1 : 0;
    const out = [];
    const back = [];
    for (const [id, seat] of this.seats) {
      const won = seat.attempt.outcome;
      seat.streak = won ? seat.streak + 1 : 0;
      if (seat.lives > 0) {
        seat.last = this.n;
        if (!won && !draw && --seat.lives === 0) { out.push(id); seat.streak = 0; }
      } else if (seat.streak >= COMEBACK && !seat.back) {
        seat.back = true;
        seat.lives = 1;
        seat.last = this.n;
        back.push(id);
      }
    }
    const left = this.alive.length;
    const over = left <= (this.alone ? 0 : 1) || this.n >= MAX_TASKS || this.draws >= MAX_DRAWS;
    this.phase = over ? 'final' : 'result';
    this.clock = 0;
    this.wait = over ? FINAL_MS : RESULT_MS;
    this.result = { k: 'result', draw, out, back, over, passed: [...this.seats].filter(([, s]) => s.attempt.outcome).map(([id]) => id) };
    this.broadcast({ ...this.result, seats: this.#seatList() });
  }

  // Whoever lasted longest is first; those still in at the end are ahead by lives.
  #standings() {
    return [...this.seats]
      .map(([id, { lives, last }]) => ({ id, score: lives > 0 ? last + lives : Math.max(0, last - 1) }))
      .sort((a, b) => b.score - a.score);
  }

  // ---- messages

  // [id, lives, tasks in a row, whether the comeback is used up]
  #seatList() {
    return [...this.seats].map(([id, { lives, streak, back }]) => [id, lives, streak, Number(back)]);
  }

  #task() {
    return {
      k: 'task', n: this.n, id: this.id, p: this.p, play: this.play, ready: this.ready, faster: this.faster,
      max: this.options.lives, seats: this.#seatList(),
    };
  }

  #sendAll(id) {
    const done = [...this.seats].filter(([, s]) => s.attempt?.outcome != null).map(([other, s]) => [other, Number(s.attempt.outcome)]);
    const started = this.phase === 'play' ? this.clock : this.play;
    this.sendTo(id, { ...this.#task(), clock: started, done, log: this.seats.get(id)?.log ?? [] });
    if (this.phase !== 'play') this.sendTo(id, { ...this.result, seats: this.#seatList() });
  }

  onPlayerConnected(id) { this.#sendAll(id); }
  onScreenConnected(id) { this.#sendAll(id); }

  onPlayerRemoved(id) { this.seats.delete(id); }

  // ---- what players do: v is the action, at the time on their own clock

  onInput(id, { n, v, at }) {
    const seat = this.seats.get(id);
    if (!seat || seat.plan || this.phase !== 'play' || n !== this.n || this.clock < -EARLY_MS) return;
    if (seat.attempt.outcome !== null || !Number.isInteger(v) || Math.abs(v) > 99 || !Number.isFinite(at)) return;
    const when = Math.round(Math.max(0, this.clock - LATE_MS, Math.min(at, this.clock + EARLY_MS)));
    if (seat.log.length < 200) seat.log.push([v, when]);
    if (seat.attempt.act(v, when) !== null) this.news.push([id, Number(seat.attempt.outcome)]);
  }
}
