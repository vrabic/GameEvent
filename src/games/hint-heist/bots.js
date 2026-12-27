import { ALARM, problemWith } from '../../../public/games/hint-heist/rules.js';
import { ideasOf } from './words.js';

const MAX_IDEA = 3;
const KNOWS = 0.85; // how often a bot gets a hint that its word list knows
const GUESSES = 0.65; // and any other hint

/** A hint for the boxes of a crew that are still closed: { word, meant }, or null. */
export function planHint(crew, boxes, used, random) {
  const closed = boxes.map((box, i) => ({ ...box, i })).filter((box) => !box.open);
  const words = closed.map((box) => box.word);
  const ideas = new Map(); // idea => { meant, risk }
  for (const { word, kind, i } of closed) {
    for (const idea of ideasOf.get(word)) {
      if (!ideas.has(idea)) ideas.set(idea, { meant: [], risk: 0 });
      const entry = ideas.get(idea);
      if (kind === crew) entry.meant.push(i);
      else entry.risk += kind === ALARM ? 3 : 1;
    }
  }
  const [best] = [...ideas]
    .filter(([idea, { meant }]) => meant.length && !used.has(idea) && !problemWith(idea, words))
    .map(([word, { meant, risk }]) => ({ word, meant: meant.slice(0, MAX_IDEA), worth: Math.min(meant.length, MAX_IDEA) - 0.8 * risk + random() * 0.5 }))
    .sort((a, b) => b.worth - a.worth);
  return best ? { word: best.word, meant: best.meant } : null;
}

/**
 * What a bot picks. Bots cannot read, so the game tells them now and then which
 * box was meant; otherwise they err like people do.
 */
export function pickBoxes(hint, boxes, random) {
  const closed = boxes.flatMap((box, i) => (box.open ? [] : [i]));
  const idea = hint.word.toLowerCase();
  const chance = hint.meant.some((i) => ideasOf.get(boxes[i].word).includes(idea)) ? KNOWS : GUESSES;
  const picks = new Set();
  for (const box of hint.meant) {
    const wrong = closed.filter((i) => !hint.meant.includes(i));
    if (boxes[box].open) continue;
    if (random() < chance || !wrong.length) picks.add(box);
    else picks.add(wrong[Math.floor(random() * wrong.length)]);
  }
  return [...picks];
}
