// The rhythm and how a tap is judged. Used by the server and by every browser,
// so that both build the same notes from the seed of a round.
export const WINDOW = 110; // a tap further from the note than this is a miss, in ms
export const PULL = [0, 0.4, 0.75, 1]; // how hard a grade pulls: miss, ok, good, perfect
export const GRADES = ['Miss', 'Okay', 'Good', 'Perfect'];
export const REST_AFTER = 8; // misses in a row until somebody no longer counts
export const CREW_COLORS = ['#f18243', '#6fe3b1', '#5abee1', '#c79bff', '#ffd23f', '#ff8ad1', '#d6ff3d', '#ffffff'];

const NEAR = 170; // a tap this close was meant for the note
const MAX_BIAS = 150;
const PHRASES = 5;
const BPM_STEP = 6;
const POWER = [1, 1, 1.25, 1.5, 2]; // by phrase, so that a round stays open until the end

// Bars of eight half beats: x is a note, X a heave that counts double.
const BARS = [
  { play: ['x.x.x.x.'], end: 'x.x.X...' },
  { play: ['x.x.x...', 'x...x.x.', 'x.x.x.x.'], end: 'x.x.X.X.' },
  { play: ['x.xxx.x.', 'x.x.xxx.', 'x.x.x...'], end: 'x.xxX...' },
  { play: ['x..x..x.', 'xxx.x.x.', 'x.xxx...'], end: 'x.xxX.X.' },
  { play: ['x..x..x.', 'x.xxx.x.', 'xxx.xxx.'], end: 'X.X.X.X.' },
];

export function gradeOf(error) {
  if (error === null) return 0;
  const off = Math.abs(error);
  return off <= 40 ? 3 : off <= 75 ? 2 : off <= WINDOW ? 1 : 0;
}

/**
 * The notes of a round, times in ms from its start.
 * notes: { t, kind: 0 warm-up | 1 note | 2 heave, power }
 * ticks: every half beat, { t, step: 0..7 in the bar, bar, phrase }, phrase -1 during the warm-up
 */
export function makeChart({ seed, bpm, warmup }) {
  const random = seeded(seed);
  const notes = [];
  const ticks = [];
  let t = 0;
  const play = (bar, half, phrase, index) => {
    [...bar].forEach((sign, step) => {
      ticks.push({ t: Math.round(t), step, bar: index, phrase });
      if (sign !== '.') {
        const kind = phrase < 0 ? 0 : sign === 'X' ? 2 : 1;
        notes.push({ t: Math.round(t), kind, power: phrase < 0 ? 0 : POWER[phrase] * kind });
      }
      t += half;
    });
  };
  for (let bar = 0; bar < warmup; bar++) play('x.x.x.x.', 30_000 / bpm, -1, bar);
  for (let phrase = 0; phrase < PHRASES; phrase++) {
    const { play: bars, end } = BARS[phrase];
    const half = 30_000 / (bpm + phrase * BPM_STEP);
    const pick = () => bars[Math.floor(random() * bars.length)];
    const [first, second] = [pick(), pick()];
    [first, second, first, end].forEach((bar, i) => play(bar, half, phrase, i));
  }
  return { notes, ticks, end: Math.round(t) };
}

function seeded(seed) {
  let state = (seed % 2147483646) + 1;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/**
 * Judges the taps of one person in their own browser, against the beat they
 * hear and see there. The way to the server therefore does not matter.
 * Headphones and screens add a steady delay of their own: the judge learns it
 * from the taps and takes it off, within limits.
 */
export class Judge {
  constructor(notes, offsets = []) {
    this.notes = notes;
    this.offsets = offsets; // how far recent taps were from their note, uncorrected
    this.next = 0; // first note without a verdict
    this.spoiled = -1; // a note that is lost because of a tap too many
  }

  get bias() {
    if (this.offsets.length < 4) return 0;
    const sorted = [...this.offsets].sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    return Math.max(-MAX_BIAS, Math.min(MAX_BIAS, median));
  }

  /** Returns { n, error, grade }, error null if the note is lost, or null for a tap without a note. */
  tap(time) {
    const at = time - this.bias;
    const near = this.#nearest(at);
    if (near < 0) return this.#stray();
    const error = Math.round(at - this.notes[near].t);
    if (Math.abs(error) > NEAR) return this.#stray();
    if (near < this.next) return this.lastTapped === near ? this.#stray() : null; // twice, or just too late
    this.offsets.push(Math.max(-250, Math.min(250, time - this.notes[near].t)));
    if (this.offsets.length > 16) this.offsets.shift();
    this.next = near + 1;
    this.lastTapped = near;
    const lost = Math.abs(error) > WINDOW || this.spoiled === near;
    return { n: near, error: lost ? null : error, grade: lost ? 0 : gradeOf(error), early: error < 0, spoiled: this.spoiled === near };
  }

  /** Returns the notes that have passed without a tap. */
  expire(time) {
    const missed = [];
    while (this.next < this.notes.length && time - this.bias > this.notes[this.next].t + WINDOW) missed.push(this.next++);
    return missed;
  }

  // Hammering away does not help: a tap without a note costs the next one.
  #stray() {
    this.spoiled = this.next;
    return null;
  }

  #nearest(at) {
    let best = -1;
    for (let n = Math.max(0, this.next - 1); n < Math.min(this.notes.length, this.next + 2); n++) {
      if (best < 0 || Math.abs(this.notes[n].t - at) < Math.abs(this.notes[best].t - at)) best = n;
    }
    return best;
  }
}
