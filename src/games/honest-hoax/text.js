import { judge } from '../ink-hunch/guess.js';

export const MAX_LENGTH = 40;

/**
 * A bluff the way the true answers are written: no article in front, a capital
 * first letter, no full stop. Otherwise the spelling would give the truth away.
 */
export function tidy(raw) {
  let text = String(raw).replace(/[\p{C}\p{Z}\s]+/gu, ' ').replace(/[’‘`´]/g, "'").trim()
    .replace(/^["'“”„«»]+|["'“”„«».,;!?…]+$/gu, '').replace(/^(a|an|the) (?=.)/i, '').trim();
  if (text.length > 4 && text === text.toUpperCase()) text = text.toLowerCase();
  text = [...text].slice(0, MAX_LENGTH).join('').trim();
  // Something has to be readable, whatever the script.
  if (!/[\p{L}\p{N}]/u.test(text)) return '';
  const [first, ...rest] = text;
  return first.toUpperCase() + rest.join('');
}

/** Two bluffs with the same key are the same bluff. */
export const keyOf = (text) => tidy(text).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, '').replace(/(?<=..)s$/, '');

/** True if a bluff says the same as the true answer, or nearly so. */
export const isTrue = (text, question) => [question.a, ...question.also].some((answer) => (
  keyOf(answer) === keyOf(text) || (answer === question.a && judge(text, answer) !== 'wrong')));
