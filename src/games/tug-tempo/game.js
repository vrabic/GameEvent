import { PULL, REST_AFTER, WINDOW, gradeOf, makeChart } from '../../../public/games/tug-tempo/rules.js';
import { makeCrews } from './crews.js';

const STEP_MS = 50;
const INTRO_MS = 7000;
const READY_MS = 3500;
const RESULT_MS = 6000;
const WINNER_MS = 6000;
const GRACE_MS = 900; // a tap may be this long on its way and still counts in full
const EARLIEST_MS = 400; // before the note: early taps plus what the clocks may differ
const STRENGTH = 0.13; // how far one note moves the rope if one crew hits it and nobody else does
const BPM = { easy: 84, normal: 100, fast: 116 };

/**
 * Tug Tempo: the crews pull at one knot by tapping to the beat.
 * A crew pulls with the average of its people, so its size does not matter.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class TugTempo {
  static id = 'tug-tempo';
  static title = 'Tug Tempo';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 3, tempo: 'normal', crews: 'by location' };

  static cleanOptions(options) {
    const { defaults } = TugTempo;
    return {
      rounds: [1, 3, 5].includes(options?.rounds) ? options.rounds : defaults.rounds,
      tempo: Object.hasOwn(BPM, options?.tempo ?? '') ? options.tempo : defaults.tempo,
      crews: ['by location', 2, 3, 4].includes(options?.crews) ? options.crews : defaults.crews,
    };
  }

  stepMs = STEP_MS;

  constructor({ players, contests = () => [], options, broadcast, sendTo, finish, random = Math.random, now = () => performance.now() }) {
    this.present = players; // () => who is in the room right now
    this.options = options;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.now = now;
    this.time = 0; // ms since the start of the match, advanced by step()
    this.steppedAt = now();

    const starters = players();
    const locations = contests().find((c) => c.id === 'place')?.teams;
    const { names, crewOf, places } = makeCrews(starters, { crews: options.crews, locations }, random);
    this.places = places;
    this.crews = names.map((name) => ({ name, score: 0, gain: 0, at: 0 })); // at: -1 in the pit, 1 at the line
    this.people = starters.map((p) => this.#person(p, crewOf.get(p.id)));
    this.round = 0;
    this.#startRound(INTRO_MS);
  }

  #person({ id, bot }, crew) {
    // Bots differ in how well they keep time.
    return { id, crew, bot, spread: 42 + this.random() * 30, misses: 0, reports: new Map() };
  }

  #startRound(wait) {
    this.round++;
    this.phase = 'pull'; // pull | result | over
    this.zero = this.time + wait; // the round's clock starts here
    this.beat = { seed: Math.floor(this.random() * 1e9), bpm: BPM[this.options.tempo], warmup: this.round === 1 ? 2 : 1 };
    this.chart = makeChart(this.beat);
    this.next = 0; // first note that has not moved the rope yet
    this.winners = [];
    for (const crew of this.crews) crew.at = crew.gain = 0;
    for (const p of this.people) { p.reports.clear(); p.misses = 0; }
    this.broadcast(this.#sync());
  }

  // ---- people

  /**
   * { k: 'hit', r: round, n: number of the note, e: ms off the beat or null for a miss },
   * judged in the browser against the beat as it is heard and seen there.
   * { k: 'ping', c } is answered at once, to set the browser's clock.
   */
  onInput(playerId, input) {
    if (input.k === 'ping') {
      if (Number.isFinite(input.c)) this.sendTo(playerId, { k: 'pong', c: input.c, at: Math.round(this.#clock()) });
      return;
    }
    const { k, r, n, e } = input;
    if (k !== 'hit' || this.phase !== 'pull' || r !== this.round || !Number.isInteger(n) || n < this.next) return;
    const note = this.chart.notes[n];
    const person = this.people.find((p) => p.id === playerId);
    if (!note || !person || person.reports.has(n) || this.#clock() < this.zero + note.t - EARLIEST_MS) return;
    person.reports.set(n, Number.isFinite(e) ? gradeOf(e) : 0);
  }

  // Between two steps the time goes on.
  #clock() {
    return this.time + Math.max(0, Math.min(1000, this.now() - this.steppedAt));
  }

  onPlayerConnected(playerId) {
    if (this.people.some((p) => p.id === playerId)) {
      this.sendTo(playerId, this.#sync());
      return;
    }
    const player = this.present().find((p) => p.id === playerId);
    if (!player) return;
    const sizes = this.crews.map((_, crew) => this.people.filter((p) => p.crew === crew).length);
    const crew = this.places.get(player.teams?.place) ?? sizes.indexOf(Math.min(...sizes));
    // Counts from the first note they hit, so a late start costs the crew nothing.
    this.people.push({ ...this.#person(player, crew), misses: REST_AFTER });
    this.broadcast(this.#sync());
  }

  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  onPlayerRemoved(playerId) {
    this.people = this.people.filter((p) => p.id !== playerId);
    this.broadcast(this.#sync());
  }

  // ---- the match

  step() {
    this.time += STEP_MS;
    this.steppedAt = this.now();
    if (this.phase === 'pull') this.#pull();
    else if (this.time >= this.until) {
      if (this.phase === 'over') this.finish(this.#standings());
      else if (this.round < this.options.rounds) this.#startRound(READY_MS);
      else {
        this.phase = 'over';
        this.until = this.time + WINNER_MS;
        this.broadcast(this.#sync());
      }
    }
  }

  // A note moves the rope once everybody has answered, or when the grace is over.
  #pull() {
    const { notes } = this.chart;
    const online = new Set(this.present().filter((p) => !p.bot).map((p) => p.id));
    while (this.phase === 'pull' && this.next < notes.length) {
      const late = this.time - this.zero - notes[this.next].t;
      if (late < WINDOW) return;
      const open = this.people.some((p) => online.has(p.id) && p.misses < REST_AFTER && !p.reports.has(this.next));
      if (open && late < GRACE_MS) return;
      this.#resolve(notes[this.next], online);
    }
  }

  #resolve(note, online) {
    const n = this.next++;
    const sums = this.crews.map(() => ({ pull: 0, people: 0 }));
    let grades = '';
    for (const p of this.people) {
      const grade = p.bot ? this.#botGrade(p) : p.reports.get(n) ?? 0;
      p.reports.delete(n);
      if (grade) p.misses = 0;
      else if (note.kind) p.misses++;
      const counts = (p.bot || online.has(p.id)) && p.misses < REST_AFTER;
      grades += counts ? grade : '-';
      if (!counts) continue;
      sums[p.crew].pull += PULL[grade];
      sums[p.crew].people++;
    }
    const force = sums.map(({ pull, people }) => (people ? pull / people : 0));
    const total = force.reduce((a, b) => a + b, 0);
    this.crews.forEach((crew, i) => {
      const others = (total - force[i]) / (force.length - 1);
      crew.at = Math.max(-1, crew.at + (force[i] - others) * note.power * STRENGTH);
    });
    this.broadcast({ k: 'n', n, at: this.#positions(), f: force.map((f) => Math.round(f * 100)), g: grades });
    if (this.next === this.chart.notes.length || this.crews.some((c) => c.at >= 1)) this.#endRound();
  }

  #botGrade(bot) {
    if (this.random() < 0.07) return 0;
    const bell = Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random());
    return gradeOf(bell * bot.spread);
  }

  #positions() {
    return this.crews.map((c) => Math.round(c.at * 1000));
  }

  // One point for every crew that ended up further back.
  #endRound() {
    const at = this.#positions();
    this.crews.forEach((crew, i) => {
      crew.gain = at.filter((other) => other < at[i]).length;
      crew.score += crew.gain;
    });
    this.winners = at.flatMap((a, i) => (a === Math.max(...at) ? [i] : []));
    this.phase = 'result';
    this.until = this.time + RESULT_MS;
    this.broadcast(this.#sync());
  }

  #standings() {
    return this.people
      .map((p) => ({ id: p.id, score: this.crews[p.crew].score }))
      .sort((a, b) => b.score - a.score);
  }

  // Everything there is to know. Between two of these, only 'n' messages.
  #sync() {
    return {
      k: 'sync',
      phase: this.phase,
      round: this.round,
      rounds: this.options.rounds,
      zero: this.zero,
      now: Math.round(this.#clock()),
      beat: this.beat,
      crews: this.crews.map(({ name, score, gain, at }) => ({ name, score, gain, at: Math.round(at * 1000) })),
      people: this.people.map((p) => [p.id, p.crew]),
      winners: this.winners,
    };
  }
}
