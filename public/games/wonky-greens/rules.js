export const MOST_STROKES = 10;

/** Ten points for a hole in one, one less for every further stroke, one more for the first ball in. */
export function pointsFor(strokes, place) {
  if (!place) return 0;
  return MOST_STROKES + 1 - Math.min(strokes, MOST_STROKES) + (place === 1 ? 1 : 0);
}

/** What golfers say to it. */
export function nameFor(strokes, par) {
  if (strokes === 1) return 'Hole in one';
  return { '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' }[Math.max(-2, strokes - par)] ?? `${strokes} strokes`;
}
