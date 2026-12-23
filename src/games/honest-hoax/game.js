import { questions } from './questions.js';
import { isTrue, keyOf, tidy } from './text.js';

const STEP_MS = 200;
const GRACE_MS = 400; // what was sent in the last moment still arrives
const HURRY_MS = 3000; // once everybody is done, time for a last change
const BEAT_MS = 3600;
const TRUTH_MS = 11_000;
const BOARD_MS = 6000;
const MIN_FALSE = 4; // the game adds its own bluffs in small groups
const MAX_BEATS = 5;
const MAX_TRIES = 8; // bluffs handed in per round, so nobody can probe for the truth
const BOT_HITS = 0.35;

export const TRUTH_POINTS = 100;
export const FOOLED_POINTS = 50;

const readingTime = (count) => Math.min(60, 16 + 2 * count) * 1000;

// Kept across matches, so an evening sees every question once before any returns.
const lastAsked = new Map();
let asked = 0;

/**
 * Everybody invents a false answer to an odd question, then all look for the
 * true one among them. See docs/adding-a-game.md for the interface.
 *
 * Until the reveal, nobody may learn which answer is true or who wrote what.
 * Whatever is broadcast, or sent to a big screen, is public. Messages:
 *   state  everything public
 *   done   who has handed something in
 *   own    for one player: the own bluff, its place in the list, the own vote
 *   note   for one player: 'true' (that is the real answer) or 'tries'
 */
export class HonestHoax {
  static id = 'honest-hoax';
  static title = 'Honest Hoax';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 6, seconds: 60 };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : HonestHoax.defaults[key]);
    return { rounds: pick('rounds', [4, 6, 8, 10]), seconds: pick('seconds', [45, 60, 90]) };
  }

  stepMs = STEP_MS;

  constructor({ players, isHost = () => false, options, broadcast, sendTo, finish, random = Math.random }) {
    Object.assign(this, { players, isHost, options, broadcast, sendTo, finish, random });
    this.scores = new Map();
    this.round = -1;
    this.paused = false;
    this.#ask();
  }

  // ---- the course of a round: write, vote, reveal, truth, board

  #ask() {
    this.round++;
    this.question = this.#drawQuestion();
    this.bluffs = new Map(); // player id => text
    this.tries = new Map();
    this.votes = new Map(); // player id => place in the list
    this.list = null; // [{ text, by: [ids], truth, house }]
    this.shown = [];
    this.outcome = null;
    this.fakes = this.#shuffle(this.question.fakes);
    for (const { id } of this.players()) this.#admit(id);
    this.#planBots(this.options.seconds * 1000, (id) => {
      const text = this.fakes.pop();
      return text && (() => this.#write(id, text));
    });
    this.#enter('write', this.options.seconds * 1000);
  }

  #drawQuestion() {
    const age = (q) => lastAsked.get(q) ?? 0;
    const oldest = Math.min(...questions.map(age));
    const pool = questions.filter((q) => age(q) === oldest);
    const question = pool[Math.floor(this.random() * pool.length)];
    lastAsked.set(question, ++asked);
    return question;
  }

  #vote() {
    const entries = new Map(); // people with the same idea share it
    for (const [id, text] of this.bluffs) {
      const key = keyOf(text);
      if (entries.has(key)) entries.get(key).by.push(id);
      else entries.set(key, { text, by: [id] });
    }
    while (entries.size < MIN_FALSE && this.fakes.length) {
      const text = this.fakes.pop();
      if (!entries.has(keyOf(text))) entries.set(keyOf(text), { text, by: [], house: true });
    }
    this.list = this.#shuffle([...entries.values(), { text: this.question.a, by: [], truth: true }]);
    this.truth = this.list.findIndex((entry) => entry.truth);
    const ms = readingTime(this.list.length);
    this.#planBots(ms, (id) => () => {
      const others = this.list.flatMap((entry, i) => (entry.truth || entry.by.includes(id) ? [] : [i]));
      this.#pick(id, this.random() < BOT_HITS ? this.truth : others[Math.floor(this.random() * others.length)]);
    });
    this.#enter('vote', ms);
    for (const { id } of this.players()) this.#sendOwn(id);
  }

  // Bluffs that worked are shown one by one, the best last, then the truth.
  #reveal() {
    const fooled = this.list.map((_, i) => [...this.votes].filter(([, pick]) => pick === i).map(([id]) => id));
    this.fooled = fooled;
    const order = this.list.map((_, i) => i).filter((i) => i !== this.truth && fooled[i].length)
      .sort((a, b) => fooled[a].length - fooled[b].length);
    this.beats = order.slice(-MAX_BEATS).map((i) => [i]);
    const rest = order.slice(0, -MAX_BEATS);
    if (rest.length) this.beats.unshift(rest);
    this.#nextBeat();
  }

  #nextBeat() {
    const beat = this.beats.shift();
    if (!beat) return this.#showTruth();
    this.shown.push(...beat.map((i) => this.#exposed(i)));
    this.beat = beat;
    this.#enter('reveal', BEAT_MS);
  }

  #exposed(i) {
    return { i, by: this.list[i].by, house: Boolean(this.list[i].house), fooled: this.fooled[i] };
  }

  #showTruth() {
    const worth = this.#worth();
    const gained = {};
    const give = (id, points) => {
      if (!this.scores.has(id)) return; // left for good
      gained[id] = (gained[id] ?? 0) + points;
      this.scores.set(id, this.scores.get(id) + points);
    };
    for (const id of this.fooled[this.truth]) give(id, worth.truth);
    this.list.forEach((entry, i) => { for (const id of entry.by) if (this.fooled[i].length) give(id, worth.fooled * this.fooled[i].length); });
    this.beat = null;
    this.shown = this.list.flatMap((_, i) => (i === this.truth ? [] : [this.#exposed(i)]));
    this.outcome = { truth: this.truth, found: this.fooled[this.truth], gained, fact: this.question.fact };
    this.#enter('truth', TRUTH_MS);
  }

  #worth() {
    const times = this.round === this.options.rounds - 1 ? 2 : 1;
    return { truth: TRUTH_POINTS * times, fooled: FOOLED_POINTS * times };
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
    if (this.phase === 'write' || this.phase === 'vote') {
      this.#moveBots();
      if (this.changed) {
        this.changed = false;
        this.broadcast({ k: 'done', ids: this.#done() });
      }
      if (this.msLeft > HURRY_MS && this.#everyoneDone()) {
        this.msLeft = HURRY_MS;
        this.broadcast(this.#state());
      }
      if (this.msLeft > -GRACE_MS) return;
      if (this.phase === 'write') this.#vote();
      else this.#reveal();
    } else if (this.msLeft <= 0) this.#goOn();
  }

  #goOn() {
    if (this.phase === 'reveal') this.#nextBeat();
    else if (this.phase === 'board') this.#ask();
    else if (this.round === this.options.rounds - 1) this.finish(this.#standings());
    else this.#enter('board', BOARD_MS);
  }

  #done() {
    return [...(this.phase === 'write' ? this.bluffs : this.votes).keys()];
  }

  #everyoneDone() {
    const done = this.phase === 'write' ? this.bluffs : this.votes;
    const awaited = this.players().filter((p) => !p.bot || this.botPlans.some((plan) => plan.id === p.id));
    return done.size > 0 && awaited.every((p) => done.has(p.id));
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
    const state = {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.msLeft),
      paused: this.paused,
      round: this.round,
      rounds: this.options.rounds,
      worth: this.#worth(),
      q: this.question.q,
      scores: Object.fromEntries(this.scores),
    };
    if (this.phase === 'write' || this.phase === 'vote') {
      state.total = this.phase === 'write' ? this.options.seconds * 1000 : readingTime(this.list.length);
      state.done = this.#done();
    }
    if (this.list) state.list = this.list.map((entry) => entry.text); // only the texts
    if (this.shown.length) state.shown = this.shown;
    if (this.phase === 'reveal') state.beat = this.beat;
    return { ...state, ...this.outcome };
  }

  #sendOwn(id) {
    const mine = this.list?.findIndex((entry) => entry.by.includes(id)) ?? -1;
    this.sendTo(id, { k: 'own', bluff: this.bluffs.get(id) ?? null, mine: mine < 0 ? null : mine, vote: this.votes.get(id) ?? null });
  }

  // ---- what players do

  onInput(id, input) {
    if (typeof input.pause === 'boolean') return this.#pause(id, input.pause);
    if (this.paused) return;
    if (input.next === true && this.isHost(id) && (this.phase === 'truth' || this.phase === 'board')) return this.#goOn();
    this.#admit(id);
    if (this.phase === 'write' && typeof input.bluff === 'string') this.#onBluff(id, input.bluff);
    if (this.phase === 'vote' && Number.isInteger(input.vote)) this.#pick(id, input.vote);
  }

  #pause(id, paused) {
    if (!this.isHost(id) || paused === this.paused) return;
    this.paused = paused;
    this.broadcast(this.#state());
  }

  #onBluff(id, raw) {
    const text = tidy(raw);
    if (!text || text === this.bluffs.get(id)) return;
    const tries = (this.tries.get(id) ?? 0) + 1;
    if (tries > MAX_TRIES) return this.sendTo(id, { k: 'note', note: 'tries' });
    this.tries.set(id, tries);
    if (isTrue(text, this.question)) return this.sendTo(id, { k: 'note', note: 'true' });
    this.#write(id, text);
    this.#sendOwn(id);
  }

  #write(id, text) {
    this.changed ||= !this.bluffs.has(id);
    this.bluffs.set(id, text);
  }

  // Can be changed until the clock stops. Nobody can fall for the own bluff.
  #pick(id, i) {
    if (!this.list[i] || this.list[i].by.includes(id) || this.votes.get(id) === i) return;
    this.changed ||= !this.votes.has(id);
    this.votes.set(id, i);
    this.#sendOwn(id);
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

  // The bluff stays in the list, so the places of the others do not move.
  onPlayerRemoved(id) {
    this.scores.delete(id);
    if (this.phase === 'write') this.bluffs.delete(id);
    if (this.phase === 'write' || this.phase === 'vote') this.votes.delete(id);
    this.changed = true;
  }

  // ---- bots

  // act(id) returns what the bot will do, or nothing if it sits this one out.
  #planBots(ms, act) {
    this.botPlans = this.players().filter((p) => p.bot).flatMap(({ id }) => {
      const run = act(id);
      return run ? [{ id, run, at: ms * (0.9 - 0.45 * this.random()) }] : [];
    });
  }

  #moveBots() {
    for (const plan of this.botPlans) {
      if (this.msLeft > plan.at || plan.acted) continue;
      plan.acted = true;
      plan.run();
    }
  }

  #shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}
