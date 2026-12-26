import { questions } from './questions.js';
import { MAX_VALUE } from '../../../public/games/give-or-take/number.js';

const STEP_MS = 200;
const GRACE_MS = 400; // what was sent in the last moment still arrives
const HURRY_MS = 3000; // once everybody has answered, time for a last change
const LINE_MS = 5000;
const TRUTH_MS = 12_000;
const BOARD_MS = 5000;

export const PLACE_POINTS = [100, 60, 40];
export const HALF_POINTS = 20;
export const EXACT_POINTS = 50;

// Kept across matches, so an evening sees every question once before any returns.
const lastAsked = new Map();
let asked = 0;

/**
 * Orders estimates by their distance from the answer. The same distance is the
 * same place. The better half gets points, at least the closest one.
 */
export function rate(guesses, answer, times = 1) {
  const list = [...guesses].map(([id, value]) => ({ id, value, off: Math.abs(value - answer) }))
    .sort((a, b) => a.off - b.off);
  const paid = Math.ceil(list.length / 2);
  return list.map((entry) => {
    const place = 1 + list.findIndex((other) => other.off === entry.off);
    const points = (place <= paid ? PLACE_POINTS[place - 1] ?? HALF_POINTS : 0) + (entry.off === 0 ? EXACT_POINTS : 0);
    return { ...entry, place, points: points * times };
  });
}

/**
 * Everybody estimates the same number, the closest get points.
 * See docs/adding-a-game.md for the interface.
 *
 * The answer stays here until the reveal, and nobody sees an estimate of
 * somebody else before the time is up. Messages:
 *   state  everything public
 *   done   who has handed in an estimate
 *   own    for one player: the own estimate
 */
export class GiveOrTake {
  static id = 'give-or-take';
  static title = 'Give or Take';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 8, seconds: 30 };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : GiveOrTake.defaults[key]);
    return { rounds: pick('rounds', [5, 8, 12]), seconds: pick('seconds', [20, 30, 45]) };
  }

  stepMs = STEP_MS;

  constructor({ players, isHost = () => false, options, broadcast, sendTo, finish, random = Math.random }) {
    Object.assign(this, { players, isHost, options, broadcast, sendTo, finish, random });
    this.scores = new Map();
    this.skills = new Map(); // how far off a bot usually is
    this.round = -1;
    this.paused = false;
    this.#ask();
  }

  // ---- the course of a round: guess, line, truth, board

  #ask() {
    this.round++;
    this.question = this.#drawQuestion();
    this.guesses = new Map(); // player id => number
    this.ranking = null;
    for (const { id } of this.players()) this.#admit(id);
    this.#planBots();
    this.#enter('guess', this.options.seconds * 1000);
  }

  #drawQuestion() {
    const age = (q) => lastAsked.get(q) ?? 0;
    const oldest = Math.min(...questions.map(age));
    const pool = questions.filter((q) => age(q) === oldest);
    const question = pool[Math.floor(this.random() * pool.length)];
    lastAsked.set(question, ++asked);
    return question;
  }

  #showTruth() {
    this.ranking = rate(this.guesses, this.question.a, this.#times());
    for (const { id, points } of this.ranking) this.scores.set(id, this.scores.get(id) + points);
    this.#enter('truth', TRUTH_MS);
  }

  #times() {
    return this.#isLast() ? 2 : 1;
  }

  #isLast() {
    return this.round === this.options.rounds - 1;
  }

  #enter(phase, ms) {
    this.phase = phase;
    this.msLeft = ms;
    this.changed = false;
    this.broadcast(this.#state());
  }

  step() {
    if (this.paused) return;
    this.msLeft -= STEP_MS;
    if (this.phase !== 'guess') {
      if (this.msLeft <= 0) this.#goOn();
      return;
    }
    this.#moveBots();
    if (this.changed) {
      this.changed = false;
      this.broadcast({ k: 'done', ids: [...this.guesses.keys()] });
    }
    if (this.msLeft > HURRY_MS && this.guesses.size && this.players().every((p) => this.guesses.has(p.id))) {
      this.msLeft = HURRY_MS;
      this.broadcast(this.#state());
    }
    if (this.msLeft > -GRACE_MS) return;
    if (this.guesses.size) this.#enter('line', LINE_MS);
    else this.#showTruth();
  }

  #goOn() {
    if (this.phase === 'line') this.#showTruth();
    else if (this.phase === 'board') this.#ask();
    else if (this.#isLast()) this.finish(this.#standings());
    else this.#enter('board', BOARD_MS);
  }

  #admit(id) {
    if (!this.scores.has(id)) this.scores.set(id, 0);
  }

  // Everyone who played, also those whose connection is down right now.
  #standings() {
    return [...this.scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
  }

  // ---- messages

  #state() {
    const { q, unit, a, fact } = this.question;
    const state = {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.msLeft),
      paused: this.paused,
      round: this.round,
      rounds: this.options.rounds,
      times: this.#times(),
      q,
      unit: unit ?? null, // null for a year
      scores: Object.fromEntries(this.scores),
    };
    if (this.phase === 'guess') return { ...state, total: this.options.seconds * 1000, done: [...this.guesses.keys()] };
    if (this.phase === 'line') return { ...state, guesses: [...this.guesses].sort((x, y) => x[1] - y[1]) };
    return { ...state, answer: a, fact, ranking: this.ranking };
  }

  #sendOwn(id) {
    this.sendTo(id, { k: 'own', guess: this.guesses.get(id) ?? null });
  }

  // ---- what players do

  onInput(id, input) {
    if (typeof input.pause === 'boolean') return this.#pause(id, input.pause);
    if (this.paused) return;
    if (input.next === true && this.isHost(id) && (this.phase === 'truth' || this.phase === 'board')) return this.#goOn();
    if (this.phase !== 'guess' || !Number.isInteger(input.guess) || input.guess < 0 || input.guess > MAX_VALUE) return;
    this.#admit(id);
    this.#guess(id, input.guess);
    this.#sendOwn(id);
  }

  #pause(id, paused) {
    if (!this.isHost(id) || paused === this.paused) return;
    this.paused = paused;
    this.broadcast(this.#state());
  }

  // Can be changed until the clock stops.
  #guess(id, value) {
    this.changed ||= !this.guesses.has(id);
    this.guesses.set(id, value);
  }

  onPlayerConnected(id) {
    this.#admit(id);
    this.sendTo(id, this.#state());
    this.#sendOwn(id);
  }

  /** A big screen: anyone may look at it, so it gets the public state only. */
  onScreenConnected(id) {
    this.sendTo(id, this.#state());
  }

  onPlayerRemoved(id) {
    this.scores.delete(id);
    this.guesses.delete(id);
    this.changed = true;
  }

  // ---- bots

  #planBots() {
    const ms = this.options.seconds * 1000;
    this.botPlans = this.players().filter((p) => p.bot).map(({ id }) => {
      if (!this.skills.has(id)) this.skills.set(id, 0.12 + 0.6 * this.random());
      return { id, at: ms * (0.88 - 0.5 * this.random()) };
    });
  }

  #moveBots() {
    for (const { id, at } of this.botPlans) {
      if (this.msLeft <= at && !this.guesses.has(id)) this.#guess(id, this.#botGuess(id));
    }
  }

  // People are off by a factor rather than by an amount, and like round numbers.
  #botGuess(id) {
    const { a, unit } = this.question;
    const drift = Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random()) * this.skills.get(id);
    if (!unit) return Math.min(2020, Math.round(a + drift * 60));
    const value = a * Math.exp(drift);
    const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
    return Math.min(MAX_VALUE, Math.max(1, Math.round(value / step) * step));
  }
}
