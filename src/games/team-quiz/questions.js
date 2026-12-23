import { starterQuestions } from './starter-questions.js';

export const LEVELS = ['easy', 'medium', 'hard'];
export const LIMITS = { question: 160, answer: 60, category: 40, by: 16 };

const clean = (text, max) => {
  if (typeof text !== 'string') return null;
  const tidy = text.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
  return tidy && [...tidy].length <= max ? tidy : null;
};

/** Returns a valid question from any input, or null. */
export function cleanQuestion(raw) {
  const q = clean(raw?.q, LIMITS.question);
  const right = clean(raw?.right, LIMITS.answer);
  const wrong = Array.isArray(raw?.wrong) ? raw.wrong.map((w) => clean(w, LIMITS.answer)) : [];
  if (!q || !right || wrong.length !== 3 || wrong.includes(null) || !LEVELS.includes(raw.level)) return null;
  if (new Set([right, ...wrong].map((a) => a.toLowerCase())).size !== 4) return null;
  const question = { q, right, wrong, level: raw.level, cat: clean(raw.cat, LIMITS.category) ?? 'General knowledge' };
  const by = clean(raw.by, LIMITS.by);
  return by ? { ...question, by } : question;
}

const starters = LEVELS.flatMap((level) => starterQuestions[level]
  .map(([cat, q, right, wrong]) => ({ q, right, wrong, level, cat })));

/**
 * Where a match gets its questions: the team's own first, then trivia, then the
 * starter set. The server fills `own` and `trivia`; without it both stay empty.
 */
export class QuestionBank {
  own = new Map(); // id => question
  trivia = { easy: [], medium: [], hard: [] };
  #uses = new Map(); // question text => how often it was asked
  onAsked = () => {}; // told about every own question that was shown
  onLow = () => {}; // told when trivia was taken

  constructor(random = Math.random) {
    this.random = random;
  }

  setUses(question, count) { this.#uses.set(question.q, count); }

  /** One question for each entry in levels, none twice. */
  draw(levels, { ownFirst = true } = {}) {
    const taken = new Set();
    const drawn = levels.map((level) => {
      const question = this.#pick(level, taken, ownFirst);
      taken.add(question.q);
      return question;
    });
    this.onLow();
    return drawn;
  }

  #pick(level, taken, ownFirst) {
    const free = (list) => list.filter((q) => q.level === level && !taken.has(q.q));
    const unused = (list) => list.filter((q) => !this.#uses.get(q.q));
    const own = ownFirst ? free([...this.own.values()]) : [];
    if (unused(own).length) return this.#any(unused(own));
    if (free(this.trivia[level]).length) {
      const question = this.#any(free(this.trivia[level]));
      this.trivia[level].splice(this.trivia[level].indexOf(question), 1);
      return question;
    }
    const rest = [...own, ...free(starters)];
    const least = Math.min(...rest.map((q) => this.#uses.get(q.q) ?? 0));
    return this.#any(rest.filter((q) => (this.#uses.get(q.q) ?? 0) === least));
  }

  #any(list) { return list[Math.floor(this.random() * list.length)]; }

  /** A question counts as used once people have seen it. */
  asked(question) {
    this.#uses.set(question.q, (this.#uses.get(question.q) ?? 0) + 1);
    this.onAsked(question);
  }
}

export const sharedBank = new QuestionBank();
