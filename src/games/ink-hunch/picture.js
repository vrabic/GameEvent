// The first four must match public/games/ink-hunch/raster.js.
export const WIDTH = 300;
export const HEIGHT = 200;
export const COLORS = 12;
export const PENS = 4;
const MAX_NUMBERS = 40_000; // two per point; keeps the catch-up message small
const MAX_STROKES = 3000;
const MAX_FILLS = 300; // each one costs the browsers some work at every undo

/**
 * The drawing as a list of strokes { c: color, w: pen, p: [x, y, x, y, ...] }.
 * Filling an area, { c: color, fill: [x, y] }, and wiping the sheet,
 * { wipe: true }, are strokes too, so that undo works for them.
 */
export class Picture {
  strokes = [];
  #numbers = 0;

  /**
   * Apply one message from the drawer. Returns the checked operation to pass
   * on, 'full' if there is no room left, or null if the message is nonsense.
   */
  apply(input) {
    switch (input.op) {
      case 'start': {
        const p = points(input.p);
        if (!p || !index(input.c, COLORS) || !index(input.w, PENS)) return null;
        if (this.#full(p)) return 'full';
        this.strokes.push({ c: input.c, w: input.w, p: [...p] });
        return { op: 'start', c: input.c, w: input.w, p };
      }
      case 'more': {
        const p = points(input.p);
        const stroke = this.strokes.at(-1);
        if (!p || !stroke?.p) return null;
        if (this.#full(p)) return 'full';
        stroke.p.push(...p);
        return { op: 'more', p };
      }
      case 'fill': {
        const at = points(input.fill);
        if (at?.length !== 2 || !index(input.c, COLORS)) return null;
        if (this.strokes.filter((s) => s.fill).length >= MAX_FILLS || this.#full(at)) return 'full';
        this.strokes.push({ c: input.c, fill: at });
        return { op: 'fill', c: input.c, fill: at };
      }
      case 'undo': {
        const stroke = this.strokes.pop();
        if (!stroke) return null;
        this.#numbers -= (stroke.p ?? stroke.fill)?.length ?? 0;
        return { op: 'undo' };
      }
      case 'wipe':
        if (!this.strokes.length || this.strokes.at(-1).wipe) return null;
        this.strokes.push({ wipe: true });
        return { op: 'wipe' };
      default:
        return null;
    }
  }

  #full(p) {
    if (this.#numbers + p.length > MAX_NUMBERS || this.strokes.length >= MAX_STROKES) return true;
    this.#numbers += p.length;
    return false;
  }
}

const index = (value, count) => Number.isInteger(value) && value >= 0 && value < count;

function points(p) {
  if (!Array.isArray(p) || p.length < 2 || p.length % 2) return null;
  const ok = p.every((n, i) => Number.isInteger(n) && n >= 0 && n < (i % 2 ? HEIGHT : WIDTH));
  return ok ? p : null;
}
