import { drawable, planDrawing, planGuesses } from './bots.js';
import { judge, mask } from './guess.js';
import { Picture } from './picture.js';
import { words } from './words.js';

const STEP_MS = 100;
const ticks = (seconds) => Math.round((seconds * 1000) / STEP_MS);
const CHOOSE_TICKS = ticks(15);
const REVEAL_TICKS = ticks(6);
const ALONE_TICKS = ticks(60); // wait this long for a second person
const ABSENT_TICKS = ticks(8); // a drawer who only reloads the page may go on
const BOT_CHOOSE_TICKS = ticks(2);
const CHOICES = 3;
const MAX_GUESS_LENGTH = 40;
const GUESS_BURST = 4;
const GUESS_REFILL_TICKS = ticks(0.5);

/**
 * One person draws a secret word, everyone else types guesses. Everybody
 * draws equally often. See docs/adding-a-game.md for the interface.
 *
 * The word must reach nobody but the drawer and those who have guessed it.
 * Whatever is broadcast, or sent to a big screen, is public. Messages:
 *   state   everything public but the drawing, which is included (ink) when it changes as a whole
 *   secret  for one player: the choices or the word of this turn
 *   ink     one drawing operation, see Picture
 *   say     a line in the guess list: by, text, or solved: true
 *   note    for one player: 'close', 'slow' or 'full'
 */
export class InkHunch {
  static id = 'ink-hunch';
  static title = 'Ink Hunch';
  static minPlayers = 2;
  static bots = true;
  static defaults = { turns: 1, seconds: 60 };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : InkHunch.defaults[key]);
    return { turns: pick('turns', [1, 2, 3]), seconds: pick('seconds', [45, 60, 90]) };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.people = () => players().map((p) => p.id); // bots included
    this.isBot = (id) => players().some((p) => p.id === id && p.bot);
    this.options = options;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.scores = new Map(); // everybody who takes part
    this.turnsTaken = new Map();
    this.turn = 1;
    this.usedWords = new Set();
    this.guessAllowance = new Map();
    this.#nextTurn();
  }

  // ---- the course of a match

  #nextTurn() {
    this.drawer = null;
    this.word = null;
    this.choices = [];
    this.solved = new Map(); // player id => points
    this.shown = new Set();
    this.absent = 0;
    this.picture = new Picture();

    const people = this.people();
    for (const id of people) this.#admit(id);
    if (people.length < 2) return this.#enter('alone', ALONE_TICKS, true);
    // Whoever has drawn least is next; among equals, whoever joined first.
    const taken = (id) => this.turnsTaken.get(id) ?? 0;
    const next = people.reduce((best, id) => (taken(id) < taken(best) ? id : best));
    if (taken(next) >= this.options.turns) return this.finish(this.#standings());

    this.drawer = next;
    this.turn = taken(next) + 1;
    this.turnsTaken.set(next, this.turn);
    this.choices = this.#drawWords(this.isBot(next) ? drawable : words);
    this.#enter('choose', CHOOSE_TICKS, true);
    this.sendTo(this.drawer, { k: 'secret', choices: this.choices });
  }

  #drawWords(list) {
    const free = list.filter((word) => !this.usedWords.has(word));
    const pool = free.length >= CHOICES ? free : [...list];
    const picked = [];
    while (picked.length < CHOICES) picked.push(...pool.splice(Math.floor(this.random() * pool.length), 1));
    // A bot takes the first one, and its drawings are few.
    for (const word of list === words ? picked : picked.slice(0, 1)) this.usedWords.add(word);
    return picked;
  }

  #startDrawing(word) {
    this.word = word;
    // Short words give nothing away, long ones up to three letters.
    const letters = word.replaceAll(' ', '').length;
    this.hints = letters < 4 ? 0 : Math.min(3, Math.floor(letters / 3));
    const total = ticks(this.options.seconds);
    this.inkTicks = 0;
    this.botDrawing = this.isBot(this.drawer) ? planDrawing(word, total * 0.6) : null;
    this.botGuesses = new Map(this.people()
      .filter((id) => id !== this.drawer && this.isBot(id))
      .map((id) => [id, planGuesses(word, total, this.random)]));
    this.sendTo(this.drawer, { k: 'secret', word });
    this.#enter('draw', ticks(this.options.seconds));
  }

  #reveal() {
    const audience = new Set([...this.people(), ...this.solved.keys()]);
    audience.delete(this.drawer);
    const share = audience.size ? this.solved.size / audience.size : 0;
    this.drawerPoints = Math.round(100 * share);
    this.#award(this.drawer, this.drawerPoints);
    this.#enter('reveal', REVEAL_TICKS);
  }

  #enter(phase, duration, withInk = false) {
    this.phase = phase;
    this.ticksLeft = duration;
    this.broadcast(this.#state(withInk));
  }

  step() {
    this.ticksLeft--;
    if (this.ticksLeft % GUESS_REFILL_TICKS === 0) {
      for (const [id, n] of this.guessAllowance) if (n < GUESS_BURST) this.guessAllowance.set(id, n + 1);
    }
    const people = this.people();
    if (this.phase === 'alone') {
      if (people.length >= 2) this.#nextTurn();
      else if (this.ticksLeft <= 0) this.finish(this.#standings());
      return;
    }
    if (this.phase === 'reveal') {
      if (this.ticksLeft <= 0) this.#nextTurn();
      return;
    }
    this.absent = people.includes(this.drawer) ? 0 : this.absent + 1;
    const drawerGone = this.absent > ABSENT_TICKS;
    if (this.phase === 'choose') {
      if (drawerGone) this.#nextTurn();
      else if (this.ticksLeft <= 0 || (this.isBot(this.drawer) && this.ticksLeft <= CHOOSE_TICKS - BOT_CHOOSE_TICKS)) {
        this.#startDrawing(this.choices[0]);
      }
      return;
    }
    if (this.ticksLeft <= 0 || drawerGone || this.#everyoneSolved(people)) return this.#reveal();
    this.#moveBots();
    this.#giveHint();
  }

  #moveBots() {
    for (const move of this.botDrawing?.shift() ?? []) this.#draw(move);
    // Nobody guesses at an empty sheet.
    if (!this.picture.strokes.length) return;
    this.inkTicks++;
    for (const [id, plan] of this.botGuesses) {
      const guess = plan.get(this.inkTicks);
      if (guess && !this.solved.has(id)) this.#onGuess(id, guess);
    }
  }

  #everyoneSolved(people) {
    const guessers = people.filter((id) => id !== this.drawer);
    return this.solved.size > 0 && guessers.every((id) => this.solved.has(id));
  }

  // Letters appear at even intervals over the second half of the time.
  #giveHint() {
    const total = ticks(this.options.seconds);
    const due = [0.5, 0.33, 0.16].slice(0, this.hints).filter((left) => this.ticksLeft <= total * left).length;
    if (this.shown.size >= due) return;
    const hidden = [...this.word].flatMap((letter, i) => (letter === ' ' || this.shown.has(i) ? [] : [i]));
    this.shown.add(hidden[Math.floor(this.random() * hidden.length)]);
    this.broadcast(this.#state());
  }

  #admit(id) {
    if (!this.scores.has(id)) this.scores.set(id, 0);
  }

  // Does nothing for a drawer who has left for good.
  #award(id, points) {
    if (this.scores.has(id)) this.scores.set(id, this.scores.get(id) + points);
  }

  #standings() {
    return [...this.scores]
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  // ---- who may see what

  #knowsWord(id) {
    return id === this.drawer || this.solved.has(id);
  }

  #state(withInk = false) {
    const state = {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.ticksLeft) * STEP_MS,
      seconds: this.options.seconds,
      turns: this.options.turns,
      turn: this.turn,
      drawer: this.drawer,
      solved: [...this.solved.keys()],
      scores: Object.fromEntries(this.scores),
    };
    if (this.word) state.word = this.phase === 'reveal' ? this.word : mask(this.word, this.shown);
    if (this.phase === 'reveal') {
      state.gained = { ...Object.fromEntries(this.solved), [this.drawer]: this.drawerPoints };
    }
    if (withInk) state.ink = this.picture.strokes;
    return state;
  }

  // ---- what players do

  onInput(playerId, input) {
    if (typeof input.guess === 'string') return this.#onGuess(playerId, input.guess);
    if (playerId !== this.drawer) return;
    if (this.phase === 'choose' && this.choices.includes(input.choose)) return this.#startDrawing(input.choose);
    if (this.phase === 'draw' && input.op) this.#draw(input);
  }

  #draw(input) {
    const done = this.picture.apply(input);
    if (done === 'full') this.sendTo(this.drawer, { k: 'note', note: 'full' });
    else if (done) this.broadcast({ k: 'ink', ...done });
  }

  #onGuess(id, raw) {
    const text = [...raw.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, MAX_GUESS_LENGTH).join('');
    if (!text || this.phase !== 'draw' || id === this.drawer) return;
    const allowance = this.guessAllowance.get(id) ?? GUESS_BURST;
    if (allowance < 1) return this.sendTo(id, { k: 'note', note: 'slow' });
    this.guessAllowance.set(id, allowance - 1);

    // Those who know the word can chat, but only among themselves.
    if (this.solved.has(id)) {
      for (const other of this.people()) {
        if (this.#knowsWord(other)) this.sendTo(other, { k: 'say', by: id, text, inside: true });
      }
      return;
    }
    const verdict = judge(text, this.word);
    if (verdict === 'close') return this.sendTo(id, { k: 'note', note: 'close', text });
    if (verdict === 'wrong') return this.broadcast({ k: 'say', by: id, text });

    const points = 40 + Math.ceil((60 * this.ticksLeft) / ticks(this.options.seconds));
    this.solved.set(id, points);
    this.#award(id, points);
    this.sendTo(id, { k: 'secret', word: this.word });
    this.broadcast({ k: 'say', by: id, solved: true });
    this.broadcast(this.#state());
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    // Latecomers do not catch up on the turns they missed.
    if (!this.turnsTaken.has(playerId)) this.turnsTaken.set(playerId, this.turn - 1);
    this.#admit(playerId);
    this.sendTo(playerId, this.#state(true));
    if (this.phase === 'choose' && playerId === this.drawer) this.sendTo(playerId, { k: 'secret', choices: this.choices });
    if (this.phase === 'draw' && this.#knowsWord(playerId)) this.sendTo(playerId, { k: 'secret', word: this.word });
  }

  /** A big screen: anyone may look at it, so it gets the public state only. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#state(true));
  }

  onPlayerRemoved(playerId) {
    this.scores.delete(playerId);
    this.solved.delete(playerId);
    this.guessAllowance.delete(playerId);
    // step() notices a missing drawer and ends the turn.
    if (playerId === this.drawer) this.absent = ABSENT_TICKS;
  }
}
