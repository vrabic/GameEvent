import { drawings } from './drawings.js';
import { judge } from './guess.js';
import { words } from './words.js';

const POINT_GAP = 6; // sheet pixels between two points, about a calm hand's speed
const MAX_POINTS = 6; // per step

export const drawable = Object.keys(drawings);

/** The drawing as operations for Picture, one list per step, over the given number of steps. */
export function planDrawing(word, steps) {
  const moves = drawings[word].flatMap((stroke) => {
    if (stroke.fill) return [{ op: 'fill', ...stroke }];
    const points = walk(stroke.p);
    return points.map((p, i) => (i ? { op: 'more', p } : { op: 'start', c: stroke.c, w: stroke.w, p }));
  });
  const perStep = Math.min(MAX_POINTS, moves.length / steps);
  const plan = [];
  moves.forEach((move, i) => { (plan[Math.floor(i / perStep)] ??= []).push(move); });
  return Array.from(plan, (step) => step ?? []);
}

// The corners of a stroke with points in between.
function walk(p) {
  const out = [[p[0], p[1]]];
  for (let i = 2; i < p.length; i += 2) {
    const [x, y] = [p[i - 2], p[i - 1]];
    const parts = Math.max(1, Math.ceil(Math.hypot(p[i] - x, p[i + 1] - y) / POINT_GAP));
    for (let n = 1; n <= parts; n++) {
      out.push([Math.round(x + ((p[i] - x) * n) / parts), Math.round(y + ((p[i + 1] - y) * n) / parts)]);
    }
  }
  return out;
}

/**
 * When a bot says what, as a map from step to guess. Bots cannot see: they are
 * told the word and only act as if they were guessing. Some never get there.
 */
export function planGuesses(word, steps, random) {
  const plan = new Map();
  const solvedAt = Math.round(steps * (0.3 + 0.9 * random()));
  for (let at = steps * (0.1 + 0.2 * random()); at < Math.min(solvedAt, steps); at += steps * (0.15 + 0.3 * random())) {
    const wrong = words[Math.floor(random() * words.length)];
    if (judge(wrong, word) === 'wrong') plan.set(Math.round(at), wrong);
  }
  if (solvedAt < steps) plan.set(solvedAt, word);
  return plan;
}
