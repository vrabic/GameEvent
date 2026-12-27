import { fits, tidy } from '../../../public/games/initial-panic/letters.js';
import { fixed, rotating } from './categories.js';
import { isMapped, keyOf, wordsFor } from './known.js';

const STEP_MS = 200;
const GRACE_MS = 500; // what was typed in the last moment still arrives
const LETTER_MS = 4400;
const STOP_MS = 15_000; // left for the others once somebody has everything
const HURRY_MS = 2000; // left once nobody has anything to do
const SCORED_MS = 3600;
const BOARD_MS = 8000;
const FILLED_EVERY = 4; // steps between two reports of who has how much
const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVZ'; // Q, W, X and Y have next to no rivers
const BOT_KNOWS = 0.8;
const BOT_BLUNDERS = 0.1;

export const POINTS = { only: 20, own: 10, shared: 5 };

const readingTime = (count) => Math.min(30, 9 + count) * 1000;

/** How many objections cancel an answer, if this many people may object. */
export const needed = (others) => (others <= 3 ? 1 : Math.max(2, Math.ceil(others / 3)));

// Kept across matches, so an evening sees everything once before any returns.
const lastUsed = new Map();
let used = 0;

/**
 * One letter, a few categories, a clock. Then the group goes through the
 * answers, one category at a time, and taps those that should not count.
 * See docs/adding-a-game.md for the interface.
 *
 * What somebody writes stays secret until its category is judged. Messages:
 *   state   everything public
 *   filled  how many answers each person has
 *   votes   the objections, and who is through with the list
 *   own     for one player: the own answers and objections
 */
export class InitialPanic {
  static id = 'initial-panic';
  static title = 'Initial Panic';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 4, categories: 5, seconds: 90 };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : InitialPanic.defaults[key]);
    return { rounds: pick('rounds', [2, 3, 4, 6]), categories: pick('categories', [4, 5, 6]), seconds: pick('seconds', [60, 90, 120]) };
  }

  stepMs = STEP_MS;

  constructor({ players, isHost = () => false, options, broadcast, sendTo, finish, random = Math.random }) {
    Object.assign(this, { players, isHost, options, broadcast, sendTo, finish, random });
    this.scores = new Map();
    this.round = -1;
    this.paused = false;
    this.steps = 0;
    this.#draw();
  }

  // ---- the course of a round: letter, write, then judge and score per category, board

  #draw() {
    this.round++;
    this.letter = this.#leastUsed([...LETTERS], 1)[0];
    this.categories = [...fixed, ...this.#leastUsed(rotating, this.options.categories - fixed.length)];
    this.answers = new Map(); // player id => one text per category
    this.stopped = null; // who had everything first
    this.list = null; // [{ key, texts, by: [ids], mapped, no: Set of ids }]
    this.gained = {};
    for (const { id } of this.players()) this.#admit(id);
    this.#enter('letter', LETTER_MS);
  }

  #leastUsed(all, count) {
    const pool = this.#shuffle(all).sort((a, b) => (lastUsed.get(a) ?? 0) - (lastUsed.get(b) ?? 0)).slice(0, count);
    for (const item of pool) lastUsed.set(item, ++used);
    return pool;
  }

  #write() {
    this.#planBots();
    this.#enter('write', this.options.seconds * 1000);
  }

  #judge(i) {
    this.category = i;
    const { id, anyWord } = this.categories[i];
    const entries = new Map();
    for (const [player, answers] of this.answers) {
      const text = answers[i];
      if (!text || !fits(text, this.letter, anyWord)) continue;
      const key = keyOf(text, id);
      const entry = entries.get(key) ?? { key, texts: [], by: [], mapped: isMapped(text, id), no: new Set() };
      entry.by.push(player);
      if (!entry.texts.some((other) => other.toLowerCase() === text.toLowerCase())) entry.texts.push(text);
      entries.set(key, entry);
    }
    // What the game knows comes last, so the eye falls on the rest first.
    this.list = [...entries.values()].sort((a, b) => a.mapped - b.mapped || a.texts[0].localeCompare(b.texts[0]));
    this.ready = new Set();
    if (!this.list.length) return this.#score();
    this.#enter('judge', readingTime(this.list.length));
    for (const { id: player } of this.players()) this.#sendOwn(player);
  }

  #score() {
    const valid = this.list.filter((entry) => !this.#isOut(entry));
    const people = valid.reduce((sum, entry) => sum + entry.by.length, 0);
    this.worth = this.list.map((entry) => {
      if (!valid.includes(entry)) return 0;
      const points = people === 1 ? POINTS.only : entry.by.length === 1 ? POINTS.own : POINTS.shared;
      for (const id of entry.by) {
        if (!this.scores.has(id)) continue; // left for good
        this.scores.set(id, this.scores.get(id) + points);
        this.gained[id] = (this.gained[id] ?? 0) + points;
      }
      return points;
    });
    this.#enter('score', SCORED_MS);
  }

  #enter(phase, ms) {
    this.phase = phase;
    this.msLeft = this.total = ms;
    this.changed = false;
    this.broadcast(this.#state());
  }

  step() {
    if (this.paused) return;
    this.steps++;
    this.msLeft -= STEP_MS;
    if (this.phase === 'write') {
      this.#moveBots();
      if (this.changed && this.steps % FILLED_EVERY === 0) {
        this.changed = false;
        this.broadcast({ k: 'filled', filled: this.#filled() });
      }
      if (this.msLeft > HURRY_MS && this.stopped !== null && this.#everyoneFull()) this.#hurry();
      if (this.msLeft <= -GRACE_MS) this.#judge(0);
    } else if (this.phase === 'judge') {
      if (this.changed) {
        this.changed = false;
        this.broadcast({ k: 'votes', ...this.#votes() });
      }
      const humans = this.#humans();
      if (this.msLeft > HURRY_MS && humans.length && humans.every(({ id }) => this.ready.has(id))) this.#hurry();
      if (this.msLeft <= 0) this.#score();
    } else if (this.msLeft <= 0) this.#goOn();
  }

  #hurry(ms = HURRY_MS) {
    this.msLeft = ms;
    this.broadcast(this.#state());
  }

  #goOn() {
    if (this.phase === 'letter') this.#write();
    else if (this.phase === 'judge') this.#score();
    else if (this.phase === 'score' && this.category < this.categories.length - 1) this.#judge(this.category + 1);
    else if (this.phase === 'board') this.#draw();
    else if (this.round === this.options.rounds - 1) this.finish(this.#standings());
    else this.#enter('board', BOARD_MS);
  }

  #humans() {
    return this.players().filter((p) => !p.bot);
  }

  #count(id) {
    return (this.answers.get(id) ?? []).filter((text, i) => text && fits(text, this.letter, this.categories[i].anyWord)).length;
  }

  #filled() {
    return Object.fromEntries([...this.answers.keys()].map((id) => [id, this.#count(id)]));
  }

  #everyoneFull() {
    return this.#humans().every(({ id }) => this.#count(id) === this.categories.length);
  }

  // Bots have no say, and nobody judges the own answer.
  #need(entry) {
    return needed(this.#humans().filter(({ id }) => !entry.by.includes(id)).length);
  }

  #isOut(entry) {
    return entry.no.size >= this.#need(entry);
  }

  #votes() {
    return { no: this.list.map((entry) => entry.no.size), need: this.list.map((entry) => this.#need(entry)), ready: [...this.ready] };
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
    const { phase } = this;
    const state = {
      k: 'state',
      phase,
      ms: Math.max(0, this.msLeft),
      total: this.total,
      paused: this.paused,
      round: this.round,
      rounds: this.options.rounds,
      letter: this.letter,
      categories: this.categories.map(({ id, label, hint, anyWord }) => ({ id, label, hint, anyWord })),
      scores: Object.fromEntries(this.scores),
    };
    if (phase === 'write') Object.assign(state, { filled: this.#filled(), stopped: this.stopped });
    if (phase === 'judge' || phase === 'score') {
      state.category = this.category;
      state.list = this.list.map(({ texts, by, mapped }) => ({ texts: texts.slice(0, 3), by, mapped }));
      Object.assign(state, this.#votes());
    }
    if (phase === 'score') state.worth = this.worth;
    if (phase === 'board') state.gained = this.gained;
    return state;
  }

  #sendOwn(id) {
    this.sendTo(id, {
      k: 'own',
      answers: this.categories.map((_, i) => this.answers.get(id)?.[i] ?? ''),
      no: this.phase === 'judge' ? this.list.flatMap((entry, i) => (entry.no.has(id) ? [i] : [])) : [],
    });
  }

  // ---- what players do

  onInput(id, input) {
    if (typeof input.pause === 'boolean') return this.#pause(id, input.pause);
    if (this.paused) return;
    if (input.next === true && this.isHost(id) && ['judge', 'score', 'board'].includes(this.phase)) return this.#goOn();
    this.#admit(id);
    const place = Number.isInteger(input.i) ? input.i : -1;
    if (this.phase === 'write') {
      if (typeof input.text === 'string' && input.round === this.round && this.categories[place]) this.#answer(id, place, input.text);
      if (input.stop === true) this.#stop(id);
    }
    // The category comes along, so a late tap cannot hit the next list.
    if (this.phase === 'judge' && input.category === this.category && input.round === this.round) {
      if (typeof input.no === 'boolean' && this.list[place]) this.#object(id, this.list[place], input.no);
      if (typeof input.ready === 'boolean') this.#setReady(id, input.ready);
    }
  }

  #pause(id, paused) {
    if (!this.isHost(id) || paused === this.paused) return;
    this.paused = paused;
    this.broadcast(this.#state());
  }

  #answer(id, i, raw) {
    if (!this.answers.has(id)) this.answers.set(id, []);
    this.answers.get(id)[i] = tidy(raw.slice(0, 200));
    this.changed = true;
  }

  #stop(id) {
    if (this.stopped !== null || this.#count(id) < this.categories.length) return;
    this.stopped = id;
    this.#hurry(Math.min(this.msLeft, STOP_MS));
  }

  #object(id, entry, no) {
    if (entry.by.includes(id) || entry.no.has(id) === no) return;
    if (no) entry.no.add(id);
    else entry.no.delete(id);
    this.changed = true;
  }

  #setReady(id, ready) {
    if (this.ready.has(id) === ready) return;
    if (ready) this.ready.add(id);
    else this.ready.delete(id);
    this.changed = true;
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

  // Answers already on the list stay there, so the places do not move.
  onPlayerRemoved(id) {
    this.scores.delete(id);
    this.answers.delete(id);
    delete this.gained[id];
    this.ready?.delete(id);
    if (this.phase === 'judge') for (const entry of this.list) entry.no.delete(id);
    this.changed = true;
  }

  // ---- bots

  #planBots() {
    const time = this.options.seconds * 1000;
    this.botPlans = this.players().filter((p) => p.bot).flatMap(({ id }) => {
      const pace = 0.45 + 0.45 * this.random();
      return this.categories.flatMap((_, i) => {
        const text = this.#botWord(i);
        const at = time * (1 - (pace * (i + 0.4 + 0.6 * this.random())) / this.categories.length);
        return text ? [{ id, i, text, at }] : [];
      });
    });
  }

  // Now and then something from another category, for the group to notice.
  #botWord(i) {
    const roll = this.random();
    if (roll >= BOT_KNOWS + BOT_BLUNDERS) return null;
    const { id } = this.categories[i];
    const from = roll < BOT_KNOWS ? id : ['animal', 'food', 'kitchen'].find((other) => other !== id);
    const words = wordsFor(from).filter((word) => fits(word, this.letter));
    return words[Math.floor(this.random() * words.length)];
  }

  #moveBots() {
    const due = this.botPlans.filter((plan) => this.msLeft <= plan.at);
    if (!due.length) return;
    this.botPlans = this.botPlans.filter((plan) => this.msLeft > plan.at);
    for (const { id, i, text } of due) if (this.scores.has(id)) this.#answer(id, i, text);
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
