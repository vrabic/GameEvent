import { sharedBank } from './questions.js';

const STEP_MS = 200;
const GRACE_MS = 400; // answers sent in the last moment still arrive
const REVEAL_MS = 8000;
const BOARD_MS = 7000;
const FINAL_MS = 15_000;
const SPEED_SHARE = 0.5; // this part of a round's points melts away with the clock
const ASK_AFTER = 3; // "Ask the team" needs this many answers to show

export const LADDERS = {
  6: [100, 200, 300, 500, 800, 1300],
  10: [100, 100, 200, 200, 300, 400, 500, 700, 1000, 1300],
  15: [100, 100, 100, 200, 200, 300, 300, 400, 400, 500, 600, 700, 800, 1000, 1300],
};
const levelOf = (index, count) => ['easy', 'medium', 'hard'][Math.floor((index * 3) / count)];
const BOT_HITS = { easy: 0.85, medium: 0.6, hard: 0.4 };

/**
 * One match of Team Quiz: everybody answers the same question at the same time.
 * The right answer and what others picked stay on the server until the clock
 * has stopped. See docs/adding-a-game.md for the interface.
 */
export class TeamQuiz {
  static id = 'team-quiz';
  static title = 'Team Quiz';
  static minPlayers = 1;
  static bots = true;
  static defaults = { rounds: 6, seconds: 30, questions: 'Ours first' };

  static cleanOptions(options) {
    const pick = (key, values) => (values.includes(options?.[key]) ? options[key] : TeamQuiz.defaults[key]);
    return {
      rounds: pick('rounds', [6, 10, 15]),
      seconds: pick('seconds', [15, 30, 45]),
      questions: pick('questions', ['Ours first', 'Only trivia']),
    };
  }

  stepMs = STEP_MS;

  constructor({ players, isHost = () => false, options, broadcast, sendTo, finish, bank = sharedBank, random = Math.random }) {
    Object.assign(this, { players, isHost, options, broadcast, sendTo, finish, bank, random });
    this.ladder = LADDERS[options.rounds];
    this.questions = bank.draw(this.ladder.map((_, i) => levelOf(i, options.rounds)), { ownFirst: options.questions === 'Ours first' });
    this.scores = new Map();
    this.jokers = new Map(); // player id => { fifty: used, ask: used }
    this.gone = new Set();
    this.round = -1;
    this.paused = false;
    this.#ask();
  }

  // ---- the course of a round: question, reveal, board (after the last: final)

  #ask() {
    this.round++;
    this.question = this.questions[this.round];
    this.bank.asked(this.question);
    this.answers = this.#shuffle([this.question.right, ...this.question.wrong]);
    this.right = this.answers.indexOf(this.question.right);
    this.picks = new Map();
    this.pickedAt = new Map(); // player id => time left at the last change of the answer
    this.hidden = new Map(); // player id => the two answers a 50:50 took away
    this.outcome = null;
    this.phase = 'question';
    this.msLeft = this.options.seconds * 1000;
    this.#planBots();
    for (const { id } of this.players()) if (!this.scores.has(id)) this.scores.set(id, 0);
    this.broadcast(this.#state());
  }

  #reveal() {
    const counts = [0, 0, 0, 0];
    const gains = {}; // only for those who had it right
    for (const [id, pick] of this.picks) {
      counts[pick]++;
      if (pick !== this.right) continue;
      gains[id] = this.#points(this.pickedAt.get(id));
      this.scores.set(id, (this.scores.get(id) ?? 0) + gains[id]);
    }
    this.outcome = { right: this.right, counts, gains };
    this.#enter('reveal', REVEAL_MS);
  }

  // All points of the round for an answer at once, half of them at the last moment.
  #points(msLeft) {
    const left = Math.max(0, msLeft) / (this.options.seconds * 1000);
    return Math.round(this.ladder[this.round] * (1 - SPEED_SHARE * (1 - left)));
  }

  #enter(phase, ms) {
    this.phase = phase;
    this.msLeft = ms;
    this.broadcast(this.#state());
  }

  step() {
    if (this.paused) return;
    this.msLeft -= STEP_MS;
    if (this.phase === 'question') {
      this.#moveBots();
      if (this.changed) this.#sendAnswered();
      if (this.msLeft <= -GRACE_MS) this.#reveal();
    } else if (this.msLeft <= 0) {
      if (this.phase === 'reveal') {
        if (this.round === this.ladder.length - 1) this.#enter('final', FINAL_MS);
        else this.#enter('board', BOARD_MS);
      } else if (this.phase === 'board') this.#ask();
      else this.finish(this.#standings());
    }
  }

  // ---- messages

  // Everything a screen needs for the current phase, the same for all.
  #state() {
    return {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.msLeft),
      paused: this.paused,
      total: this.options.seconds,
      round: this.round,
      ladder: this.ladder,
      cat: this.question.cat,
      level: this.question.level,
      by: this.question.by,
      q: this.question.q,
      answers: this.answers,
      answered: this.phase === 'question' ? [...this.picks.keys()] : [],
      scores: Object.fromEntries([...this.scores].filter(([id]) => !this.gone.has(id))),
      ...this.outcome,
    };
  }

  // What only this one player may know.
  #sendOwn(id, extra) {
    const { fifty = false, ask = false } = this.jokers.get(id) ?? {};
    this.sendTo(id, { k: 'own', pick: this.picks.get(id) ?? null, hidden: this.hidden.get(id) ?? [], fifty, ask, ...extra });
  }

  #sendAnswered() {
    this.changed = false;
    this.broadcast({ k: 'answered', ids: [...this.picks.keys()] });
  }

  // ---- what players do

  onInput(id, input) {
    if (typeof input.pause === 'boolean') return this.#pause(id, input.pause);
    if (this.phase !== 'question' || this.paused) return;
    if (!this.scores.has(id)) this.scores.set(id, 0);
    if (Number.isInteger(input.pick)) this.#answer(id, input.pick);
    else if (input.joker === 'fifty') this.#fifty(id);
    else if (input.joker === 'ask') this.#askTeam(id);
    else if (input.show === true && this.#allAnswered()) this.#reveal();
  }

  // Stops the clock in any phase until the host goes on. Nobody can answer
  // meanwhile, so a pause gives no one an advantage.
  #pause(id, paused) {
    if (!this.isHost(id) || paused === this.paused) return;
    this.paused = paused;
    this.broadcast(this.#state());
  }

  // The last choice before the clock stops counts, and so does its time. Sending
  // the same choice again costs nothing.
  #answer(id, pick) {
    if (pick < 0 || pick > 3 || this.hidden.get(id)?.includes(pick) || this.picks.get(id) === pick) return;
    this.changed ||= !this.picks.has(id);
    this.picks.set(id, pick);
    this.pickedAt.set(id, this.msLeft);
    this.#sendOwn(id);
  }

  #fifty(id) {
    if (!this.#spend(id, 'fifty')) return;
    const wrong = this.#shuffle([0, 1, 2, 3].filter((n) => n !== this.right));
    this.hidden.set(id, wrong.slice(0, 2));
    if (this.hidden.get(id).includes(this.picks.get(id))) {
      this.picks.delete(id);
      this.changed = true;
    }
    this.#sendOwn(id);
  }

  #askTeam(id) {
    const others = [...this.picks].filter(([other]) => other !== id);
    if (others.length < Math.min(ASK_AFTER, this.players().length - 1) || !others.length || !this.#spend(id, 'ask')) return;
    const counts = [0, 0, 0, 0];
    for (const [, pick] of others) counts[pick]++;
    this.#sendOwn(id, { team: counts });
  }

  #spend(id, joker) {
    const used = this.jokers.get(id) ?? {};
    if (used[joker]) return false;
    this.jokers.set(id, { ...used, [joker]: true });
    return true;
  }

  #allAnswered() {
    return this.players().every(({ id }) => this.picks.has(id));
  }

  onPlayerConnected(id) {
    this.sendTo(id, this.#state());
    this.#sendOwn(id);
  }

  // Screens that only watch get the same as everybody and nothing of their own.
  onScreenConnected(id) {
    this.sendTo(id, this.#state());
  }

  onPlayerRemoved(id) {
    this.gone.add(id);
    this.picks.delete(id);
    this.changed = true;
  }

  // Everyone who played, also those whose connection is down right now.
  #standings() {
    return [...this.scores]
      .filter(([id]) => !this.gone.has(id))
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  // ---- bots

  #planBots() {
    const wrong = [0, 1, 2, 3].filter((n) => n !== this.right);
    this.botPlans = this.players().filter((p) => p.bot).map(({ id }) => ({
      id,
      at: this.msLeft * (1 - (0.1 + this.random() * 0.55)),
      pick: this.random() < BOT_HITS[this.question.level] ? this.right : wrong[Math.floor(this.random() * 3)],
    }));
  }

  #moveBots() {
    for (const { id, at, pick } of this.botPlans) if (this.msLeft <= at && !this.picks.has(id)) this.#answer(id, pick);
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
