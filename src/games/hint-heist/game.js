import { ALARM, BOXES, CREWS, EMPTY, LOOT, MAX_CHAT, MAX_MEANT, WIN_BONUS, planOf, problemWith } from '../../../public/games/hint-heist/rules.js';
import { pickBoxes, planHint } from './bots.js';
import { words } from './words.js';

const STEP_MS = 200;
const INTRO_MS = [30_000, 12_000]; // the first vault explains the rules
const GUESS_MS = 60_000;
const HURRY_MS = 5000; // once everybody is done, time for a last change
const READY_MS = 1200;
const BEAT_MS = 3400; // one box opens
const PAUSE_MS = 1800; // before the first box
const OVER_MS = 25_000;
const AWAY_MS = 10_000; // a planner whose connection is down this long is replaced
const CHAT_GAP_MS = 400;
const CHAT_KEPT = 40;
const NO_HINT_PICKS = 1;

export const MAX_ROUNDS = 8;

// Kept across matches, so an evening sees every word once before any returns.
const lastUsed = new Map();
let drawn = 0;

/**
 * Two crews break into the same vault. In each crew one planner knows what is
 * in the boxes and says one word per round; the others pick the boxes. Both
 * crews play at the same time. See docs/adding-a-game.md for the interface.
 *
 * Only planners may learn what is in a closed box, and only a crew may see its
 * own picks and chat. Messages:
 *   state  everything public
 *   crew   for one crew: picks, warnings, who is done, who knows the plan
 *   plan   for planners: what is in every box, and what the hint was meant for
 *   chat   for one crew: { lines, all } where all replaces what was there
 *   note   for one player: why a hint was refused
 */
export class HintHeist {
  static id = 'hint-heist';
  static title = 'Hint Heist';
  static minPlayers = 4;
  static bots = true;
  static defaults = { vaults: 2, seconds: 90, crews: 'mixed' };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : HintHeist.defaults[key]);
    return { vaults: pick('vaults', [1, 2, 3, 4]), seconds: pick('seconds', [60, 90, 120]), crews: pick('crews', ['mixed', 'by location']) };
  }

  stepMs = STEP_MS;

  constructor({ players, isHost = () => false, contests = () => [], options, broadcast, sendTo, finish, random = Math.random, now = () => performance.now() }) {
    Object.assign(this, { players, isHost, options, broadcast, sendTo, finish, random, now });
    this.people = new Map(); // id => { crew, bot, planned: how often }
    this.crews = CREWS.map(() => ({ score: 0, wins: 0 }));
    this.paused = false;
    this.vault = -1;
    this.#makeCrews(contests().some((c) => c.id === 'place'));
    this.#openVault();
  }

  // ---- crews

  // People from one location stay together, the largest group is placed first.
  #makeCrews(places) {
    const groups = new Map();
    for (const p of this.#shuffle(this.players())) {
      const place = places && this.options.crews === 'by location' ? p.teams?.place : undefined;
      const key = place === undefined ? `alone ${p.id}` : place;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    const order = [...groups.values()].sort((a, b) => b.length - a.length || a[0].bot - b[0].bot);
    for (const group of order) {
      const crew = this.#smallerCrew();
      for (const p of group) this.#admit(p, crew);
    }
    // Everybody from one place: a crew needs a planner and somebody who picks.
    for (const crew of [0, 1]) {
      while (this.#membersOf(crew).length < 2 && this.#membersOf(1 - crew).length > 2) {
        this.people.get(this.#membersOf(1 - crew).at(-1)).crew = crew;
      }
    }
  }

  #smallerCrew() {
    const [a, b] = [0, 1].map((crew) => this.#membersOf(crew).length);
    return a === b ? Math.floor(this.random() * 2) : a < b ? 0 : 1;
  }

  #admit({ id, bot }, crew) {
    this.people.set(id, { crew, bot, planned: 0 });
  }

  #membersOf(crew) {
    return [...this.people].filter(([, p]) => p.crew === crew).map(([id]) => id);
  }

  #present(crew) {
    const here = new Set(this.players().map((p) => p.id));
    return this.#membersOf(crew).filter((id) => here.has(id));
  }

  // Those who have not seen the plan of this vault.
  #pickers(crew) {
    return this.#present(crew).filter((id) => !this.crews[crew].knows.has(id));
  }

  // Everybody plans once before anybody plans twice, people before bots. Only a
  // single person among bots starts with picking, which explains the game better.
  #nextPlanner(crew, except = new Set()) {
    const able = this.#present(crew).filter((id) => !except.has(id) && !this.crews[crew].knows.has(id));
    const botsFirst = this.vault === 0 && able.filter((id) => !this.people.get(id).bot).length === 1;
    const rank = (id) => {
      const { bot, planned } = this.people.get(id);
      return 2 * planned + (bot === botsFirst ? 0 : 1);
    };
    return this.#shuffle(able).sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }

  // ---- the course of a vault: intro, then rounds of hint, guess, open, then over

  #openVault() {
    this.vault++;
    this.round = 0;
    this.result = null;
    this.log = []; // { round, crew, word, count, meant }; meant stays here until the vault is over
    this.boxes = this.#fillBoxes();
    this.crews.forEach((crew, i) => {
      Object.assign(crew, { knows: new Set(), hint: null, picks: new Map(), warnings: new Map(), done: new Set(), chat: [], away: 0, passed: new Set() });
      crew.planner = null;
      crew.planner = this.#nextPlanner(i);
    });
    this.#enter('intro', INTRO_MS[Math.min(this.vault, 1)]);
    this.#sendCrews();
    for (const { id } of this.players()) this.#sendChat(id);
  }

  #fillBoxes() {
    const age = (word) => lastUsed.get(word) ?? 0;
    const chosen = this.#shuffle(words).sort((a, b) => age(a) - age(b)).slice(0, BOXES);
    for (const word of chosen) lastUsed.set(word, ++drawn);
    const kinds = Array.from({ length: BOXES }, (_, i) => (i < LOOT ? 0 : i < 2 * LOOT ? 1 : i < BOXES - 1 ? EMPTY : ALARM));
    this.#shuffle(kinds).forEach((kind, i) => { chosen[i] = { word: chosen[i], kind, open: false }; });
    return chosen;
  }

  #startHints() {
    if (this.round === 0) {
      for (const crew of this.crews) {
        if (crew.planner === null) continue;
        crew.knows.add(crew.planner);
        this.people.get(crew.planner).planned++;
      }
    }
    this.round++;
    this.opening = null;
    for (const crew of this.crews) {
      crew.hint = null;
      crew.picks.clear();
      crew.done.clear();
      crew.botAt = this.options.seconds * 1000 * (0.75 - 0.2 * this.random());
    }
    this.#enter('hint', this.options.seconds * 1000);
    this.#sendCrews();
    this.#sendPlans();
  }

  #startGuess() {
    this.crews.forEach((crew, i) => {
      if (crew.hint) this.log.push({ round: this.round, crew: i, ...crew.hint });
      crew.botPlans = this.#pickers(i).filter((id) => this.people.get(id).bot)
        .map((id) => ({ id, at: GUESS_MS * (0.92 - 0.45 * this.random()) }));
    });
    this.#enter('guess', GUESS_MS);
    this.#sendCrews();
  }

  // The crew that is behind starts, then the crews take turns.
  #startOpening() {
    const plans = this.crews.map((crew) => planOf(crew.picks.values(), this.#limit(crew)));
    const [a, b] = this.crews.map((_, i) => this.#left(i));
    const first = a === b ? (this.round + this.vault) % 2 : a > b ? 0 : 1;
    this.queues = plans;
    this.turn = first;
    this.opening = null;
    this.#enter('open', PAUSE_MS);
    this.#sendCrews();
  }

  #openNext() {
    for (let tries = 0; tries < 2; tries++) {
      const crew = this.turn;
      this.turn = 1 - crew;
      if (this.#left(crew) === 0) continue; // done, there is only trouble left to open
      const queue = this.queues[crew];
      while (queue.length && this.boxes[queue[0]].open) queue.shift(); // the others were faster
      if (!queue.length) continue;
      const box = queue.shift();
      const { kind } = this.boxes[box];
      this.boxes[box].open = true;
      if (kind !== crew) this.queues[crew] = []; // a mistake ends the turn
      this.opening = { crew, box, kind };
      if (kind < 2) this.crews[kind].score++;
      if (kind === ALARM) this.queues = [[], []];
      return this.#enter('open', BEAT_MS);
    }
    return this.#endRound();
  }

  #endRound() {
    const left = [this.#left(0), this.#left(1)];
    const alarm = this.opening?.kind === ALARM ? this.opening.crew : null;
    if (alarm !== null) this.#endVault('alarm', [1 - alarm]);
    else if (left.includes(0)) this.#endVault('loot', [0, 1].filter((crew) => left[crew] === 0));
    else if (this.round >= MAX_ROUNDS) this.#endVault('time', left[0] === left[1] ? [] : [left[0] < left[1] ? 0 : 1]);
    else this.#startHints();
  }

  #endVault(why, winners) {
    for (const crew of winners) {
      this.crews[crew].score += WIN_BONUS;
      this.crews[crew].wins++;
    }
    const alarm = this.boxes.findIndex((box) => box.kind === ALARM);
    const warned = this.crews.flatMap((crew) => [...crew.warnings].filter(([, box]) => box === alarm).map(([id]) => id));
    this.result = { why, winners, by: why === 'alarm' ? this.opening.crew : null, warned };
    this.#enter('over', OVER_MS);
  }

  #left(crew) {
    return this.boxes.filter((box) => box.kind === crew && !box.open).length;
  }

  #limit(crew) {
    return crew.hint ? crew.hint.meant.length : NO_HINT_PICKS;
  }

  #enter(phase, ms) {
    this.phase = phase;
    this.msLeft = this.total = ms;
    this.broadcast(this.#state());
  }

  step() {
    if (this.paused) return;
    this.msLeft -= STEP_MS;
    if (this.phase === 'hint') this.#stepHint();
    else if (this.phase === 'guess') this.#stepGuess();
    if (this.msLeft <= 0) this.#goOn();
    for (const [i, crew] of this.crews.entries()) if (crew.changed) this.#sendCrew(i);
  }

  #goOn() {
    if (this.phase === 'intro') this.#startHints();
    else if (this.phase === 'hint') this.#startGuess();
    else if (this.phase === 'guess') this.#startOpening();
    else if (this.phase === 'open') this.#openNext();
    else if (this.vault + 1 < this.options.vaults) this.#openVault();
    else this.finish(this.#standings());
  }

  #stepHint() {
    this.crews.forEach((crew, i) => {
      if (crew.hint) return;
      const here = this.#present(i).includes(crew.planner);
      crew.away = here ? 0 : crew.away + STEP_MS;
      if (crew.away >= AWAY_MS && this.#pickers(i).length > 1) this.#replacePlanner(i);
      if (this.people.get(crew.planner)?.bot && this.msLeft <= crew.botAt) {
        const used = new Set(this.log.filter((entry) => entry.crew === i).map((entry) => entry.word));
        const hint = planHint(i, this.boxes, used, this.random);
        if (hint) this.#takeHint(i, hint);
        else crew.botAt = -1;
      }
    });
    // Nobody waits for a crew that has nobody left to plan.
    if (this.crews.every((crew) => crew.hint || crew.planner === null)) this.#hurry(READY_MS);
  }

  #replacePlanner(i) {
    const crew = this.crews[i];
    crew.planner = this.#nextPlanner(i);
    crew.away = 0;
    crew.knows.add(crew.planner);
    crew.picks.delete(crew.planner);
    crew.done.delete(crew.planner);
    this.people.get(crew.planner).planned++;
    crew.botAt = Math.min(this.msLeft, this.options.seconds * 1000) * 0.6;
    this.broadcast(this.#state());
    this.#sendPlan(crew.planner);
    crew.changed = true;
  }

  #takeHint(i, { word, meant }) {
    this.crews[i].hint = { word, meant };
    this.crews[i].changed = true;
    this.broadcast(this.#state());
    for (const id of this.crews[i].knows) this.#sendPlan(id);
  }

  #stepGuess() {
    this.crews.forEach((crew) => {
      for (const plan of crew.botPlans) {
        if (this.msLeft > plan.at || plan.acted) continue;
        plan.acted = true;
        if (crew.hint) crew.picks.set(plan.id, pickBoxes(crew.hint, this.boxes, this.random));
        crew.done.add(plan.id);
        crew.changed = true;
      }
    });
    if ([0, 1].every((i) => this.#pickers(i).every((id) => this.crews[i].done.has(id)))) this.#hurry(HURRY_MS);
  }

  #hurry(ms) {
    if (this.msLeft <= ms) return;
    this.msLeft = ms;
    this.broadcast(this.#state());
  }

  // ---- messages

  #state() {
    const over = this.phase === 'over';
    const hintsOut = this.phase === 'guess' || this.phase === 'open' || over;
    return {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.msLeft),
      total: this.total,
      paused: this.paused,
      vault: this.vault,
      vaults: this.options.vaults,
      round: this.round,
      rounds: MAX_ROUNDS,
      crews: this.crews.map((crew, i) => ({
        ids: this.#membersOf(i),
        planner: crew.planner,
        score: crew.score,
        wins: crew.wins,
        left: this.#left(i),
        ready: Boolean(crew.hint),
        hint: hintsOut && crew.hint ? { word: crew.hint.word, count: crew.hint.meant.length } : null,
      })),
      boxes: this.boxes.map(({ word, kind, open }) => ({ word, open, ...((open || over) && { kind }) })),
      log: this.log.map(({ round, crew, word, meant }) => ({ round, crew, word, count: meant.length, ...(over && { meant }) })),
      ...(this.phase === 'open' && { opening: this.opening }),
      ...(over && { result: this.result }),
    };
  }

  #sendCrews() {
    this.#sendCrew(0);
    this.#sendCrew(1);
  }

  #sendCrew(i, only = null) {
    const crew = this.crews[i];
    if (only === null) crew.changed = false;
    const message = {
      k: 'crew',
      crew: i,
      limit: this.#limit(crew),
      picks: Object.fromEntries(crew.picks),
      warnings: Object.fromEntries(crew.warnings),
      done: [...crew.done],
      knows: [...crew.knows],
    };
    // How many boxes a hint is for stays hidden until the crews start to pick.
    if (this.phase === 'hint' || this.phase === 'intro') message.limit = 0;
    for (const id of only === null ? this.#membersOf(i) : [only]) this.sendTo(id, message);
  }

  #sendPlans() {
    for (const crew of this.crews) for (const id of crew.knows) this.#sendPlan(id);
  }

  #sendPlan(id) {
    const crew = this.crews[this.people.get(id)?.crew];
    if (!crew?.knows.has(id)) return;
    this.sendTo(id, { k: 'plan', kinds: this.boxes.map((box) => box.kind), hint: crew.hint });
  }

  #sendChat(id) {
    const { crew } = this.people.get(id) ?? {};
    if (crew !== undefined) this.sendTo(id, { k: 'chat', all: true, lines: this.crews[crew].chat });
  }

  // ---- what players do

  onInput(id, input) {
    if (typeof input.pause === 'boolean') return this.#pause(id, input.pause);
    const person = this.people.get(id);
    if (!person) return;
    const crew = this.crews[person.crew];
    if (typeof input.say === 'string') return this.#say(id, person, crew, input.say);
    if (this.paused) return;
    if (input.next === true && this.isHost(id) && (this.phase === 'intro' || this.phase === 'over')) return this.#goOn();
    if (this.phase === 'intro' && typeof input.plan === 'boolean') return this.#changePlanner(id, person.crew, input.plan);
    if (crew.knows.has(id)) {
      if (this.phase === 'hint' && id === crew.planner && !crew.hint && typeof input.hint === 'string') this.#onHint(id, person.crew, input);
      return;
    }
    if (Number.isInteger(input.warn)) this.#warn(id, crew, input.warn);
    if (this.phase !== 'guess') return;
    if (Number.isInteger(input.pick)) this.#pick(id, crew, input.pick);
    if (typeof input.done === 'boolean') this.#done(id, crew, input.done);
  }

  #pause(id, paused) {
    if (!this.isHost(id) || paused === this.paused) return;
    this.paused = paused;
    this.broadcast(this.#state());
  }

  // Before the plan is handed out, a planner can pass the job on, and anybody
  // can take it from a bot or after it was passed on.
  #changePlanner(id, i, wants) {
    const crew = this.crews[i];
    if (wants) {
      if (id === crew.planner || !(crew.passed.size || this.people.get(crew.planner)?.bot)) return;
      crew.planner = id;
      crew.passed.clear();
    } else {
      if (id !== crew.planner) return;
      crew.passed.add(id);
      const next = this.#nextPlanner(i, crew.passed);
      if (next === null) return;
      crew.planner = next;
    }
    this.broadcast(this.#state());
  }

  #onHint(id, i, { hint, meant }) {
    const word = hint.trim();
    if (!Array.isArray(meant)) return;
    const boxes = [...new Set(meant)];
    if (!boxes.length || boxes.length > MAX_MEANT || !boxes.every((b) => this.boxes[b]?.kind === i && !this.boxes[b].open)) return;
    const problem = problemWith(word, this.boxes.filter((box) => !box.open).map((box) => box.word));
    if (problem) return this.sendTo(id, { k: 'note', note: problem });
    this.#takeHint(i, { word, meant: boxes });
  }

  #pick(id, crew, box) {
    if (!this.boxes[box] || this.boxes[box].open) return;
    const mine = crew.picks.get(id) ?? [];
    const limit = this.#limit(crew);
    const next = mine.includes(box) ? mine.filter((b) => b !== box) : [...mine, box].slice(-limit); // the oldest pick makes room
    crew.picks.set(id, next);
    if (next.length === limit) crew.done.add(id);
    else crew.done.delete(id);
    crew.changed = true;
  }

  #done(id, crew, done) {
    if (done) crew.done.add(id);
    else crew.done.delete(id);
    crew.changed = true;
  }

  #warn(id, crew, box) {
    if (this.phase === 'over' || !this.boxes[box] || this.boxes[box].open) return;
    if (crew.warnings.get(id) === box) crew.warnings.delete(id);
    else crew.warnings.set(id, box);
    crew.changed = true;
  }

  // Whoever has seen the plan only reads along.
  #say(id, person, crew, raw) {
    const text = [...raw.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, MAX_CHAT).join('');
    if (!text || (crew.knows.has(id) && this.phase !== 'over') || this.now() - (person.saidAt ?? -Infinity) < CHAT_GAP_MS) return;
    person.saidAt = this.now();
    const line = { from: id, text };
    crew.chat = [...crew.chat, line].slice(-CHAT_KEPT);
    for (const member of this.#membersOf(person.crew)) this.sendTo(member, { k: 'chat', lines: [line] });
  }

  onPlayerConnected(id) {
    if (!this.people.has(id)) {
      const player = this.players().find((p) => p.id === id);
      if (!player) return;
      const crew = this.#smallerCrew();
      this.#admit(player, crew);
      if (this.crews[crew].planner === null) this.crews[crew].planner = id;
      this.broadcast(this.#state());
    } else this.sendTo(id, this.#state());
    this.#sendCrew(this.people.get(id).crew, id);
    this.#sendPlan(id);
    this.#sendChat(id);
  }

  /** A big screen: anyone may look at it, so it gets the public state only. */
  onScreenConnected(id) {
    this.sendTo(id, this.#state());
  }

  onPlayerRemoved(id) {
    const person = this.people.get(id);
    if (!person) return;
    this.people.delete(id);
    const crew = this.crews[person.crew];
    for (const list of [crew.picks, crew.warnings, crew.done, crew.knows]) list.delete(id);
    if (crew.planner === id) {
      crew.planner = null;
      if (this.phase === 'intro') crew.planner = this.#nextPlanner(person.crew);
      else crew.away = AWAY_MS; // replaced as soon as a hint is needed
    }
    crew.changed = true;
    if (this.#membersOf(0).length && this.#membersOf(1).length) this.broadcast(this.#state());
    else this.finish(this.#standings());
  }

  // Everyone who played, also those whose connection is down right now.
  #standings() {
    return [...this.people].map(([id, { crew }]) => ({ id, score: this.crews[crew].score })).sort((a, b) => b.score - a.score);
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
