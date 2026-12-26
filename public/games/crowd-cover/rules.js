// What the server and the browser both have to know about Crowd Cover.
export const STEP_MS = 50;
export const SPEED = 4.5; // units per step, the same for every figure
export const STAND = 8; // the "direction" of a figure that stands still
const D = Math.SQRT1_2;
// Everybody walks in these eight directions only, whoever steers them.
export const DIRECTIONS = [[1, 0], [D, D], [0, 1], [-D, D], [-1, 0], [-D, -D], [0, -1], [D, -D], [0, 0]];

export const REACH = 190; // how close a figure has to be to unmask it
export const PLACE_RADIUS = 105;
export const ERRAND_MS = 2000; // standing still at the right place
export const ERRAND_PAY = [10, 15, 20, 25, 30]; // grows with every errand until somebody unmasks you
export const CATCH_PAY = 50;
export const MISS_COST = 25;
export const REST_MS = 6000; // between two attempts to unmask somebody
export const OUT_MS = 4000;

const FULL = { width: 1700, height: 1180, figures: 72 };
const PLACES = [
  ['the fountain', 0.5, 0.63], ['the tea stand', 0.15, 0.24], ['the bookstall', 0.5, 0.15],
  ['the jukebox', 0.85, 0.24], ['the tree', 0.16, 0.8], ['the telescope', 0.84, 0.8],
];

export const figuresFor = (people) => Math.max(30, Math.min(FULL.figures, Math.round(12 + people * 2.6)));

/** The square and its six places. A bigger crowd gets a bigger square. */
export function squareFor(figures) {
  const scale = Math.max(0.74, Math.min(1, Math.sqrt(figures / FULL.figures)));
  const width = Math.round(FULL.width * scale);
  const height = Math.round(FULL.height * scale);
  return { width, height, places: PLACES.map(([name, x, y]) => ({ name, x: Math.round(x * width), y: Math.round(y * height) })) };
}

export const placeAt = (square, x, y) => square.places.findIndex((p) => Math.hypot(p.x - x, p.y - y) <= PLACE_RADIUS);
export const payFor = (streak) => ERRAND_PAY[Math.min(streak, ERRAND_PAY.length - 1)];

// How a figure looks says nothing about who steers it.
export const COATS = 8;
export const HATS = 6;
export const LOOKS = COATS * HATS;
