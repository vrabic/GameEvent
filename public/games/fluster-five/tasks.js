// The mini tasks and their rules, used by the browser and by the server.
//
// Each task is described by its parameters and by what the player did and when
// (milliseconds since the start). The browser judges its own player at once;
// the server judges the same actions again with the same code, and its verdict
// counts. So nobody has to wait for the line, and nobody can just claim a win.
//
// A task has
//   say, how       the command and one line of explanation (text, or a function of p)
//   input          'tap' | 'hold' | 'sides' | 'arrows' | 'choice' | 'letters' | 'none'
//   time           factor on the usual playing time (default 1)
//   make           ({ random, level, play }) => p, plain data; level is 0 to 7
//   start          (p) => s, what one player has done so far
//   act            (p, s, value, at) => true if won, false if lost, otherwise it goes on
//   advance        (p, s, at) => false if time alone has lost it
//   end            (p, s) => boolean, when the time is up (default: lost)

export const LEVELS = 7;
export const SHAPES = ['circle', 'square', 'triangle', 'star', 'heart', 'drop'];
export const AIR_MS = 620; // how long a jump lasts
const TOUCH_MS = 70; // an obstacle is under the runner this long before and after its moment

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const whole = (random, min, max) => min + Math.floor(random() * (max - min + 1));
const oneOf = (random, list) => list[Math.floor(random() * list.length)];
export function shuffled(random, list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
/** Up to `count` moments between from and to, at least `gap` apart. */
function moments(random, count, from, to, gap) {
  const n = clamp(Math.min(count, 1 + Math.floor((to - from) / gap)), 1, count);
  const slack = Math.max(0, to - from - (n - 1) * gap);
  const offsets = Array.from({ length: n }, () => random() * slack).sort((a, b) => a - b);
  return offsets.map((offset, i) => Math.round(from + offset + i * gap));
}

// ---- where moving things are, for the rules and for the picture

/** The marker of "Stop it", 0 to 1, to and fro. */
export function markerAt(p, at) {
  const x = ((at / p.period) * 2 + p.shift) % 2;
  return x < 1 ? x : 2 - x;
}
/** How full the glass is, 0 to 1. */
export const fillAt = (p, s, at) => (s.from === null ? 0 : (at - s.from) / p.full);

// ---- rules several tasks share

const choice = {
  input: 'choice',
  start: () => ({}),
  // Before p.from there is nothing to choose yet.
  act: (p, s, value, at) => (at < (p.from ?? 0) ? undefined : value === p.right),
};

const lanes = {
  input: 'sides',
  start: () => ({ lane: 1, next: 0 }),
  act(p, s, value) { s.lane = clamp(s.lane + Math.sign(value), 0, 2); },
  advance(p, s, at) {
    while (s.next < p.waves.length && p.waves[s.next].at <= at) {
      if (!p.waves[s.next++].safe.includes(s.lane)) return false;
    }
  },
  end: () => true,
};

const sequence = {
  start: () => ({ done: 0 }),
  act(p, s, value) {
    if (value !== p.order[s.done]) return false;
    if (++s.done === p.order.length) return true;
  },
};

export const TASKS = {
  stop: {
    say: 'Stop it', how: 'Stop the marker inside the orange zone.', input: 'tap',
    make: ({ random, level }) => {
      const width = Math.max(0.13, 0.28 - level * 0.022);
      return { period: Math.max(1100, 2300 - level * 170), shift: random() * 2, from: 0.08 + random() * (0.84 - width), width };
    },
    start: () => ({}),
    act: (p, s, value, at) => { s.at = at; const x = markerAt(p, at); return x >= p.from && x <= p.from + p.width; },
  },

  jump: {
    say: 'Jump', how: 'Hop over everything that comes your way.', input: 'tap',
    make: ({ random, level, play }) => ({
      hurdles: moments(random, 1 + Math.min(3, Math.floor(level / 2) + 1), 1000, play - 250, 900),
    }),
    start: () => ({ jump: null, next: 0, jumps: 0 }),
    act(p, s, value, at) { if (s.jump === null || at >= s.jump + AIR_MS) { s.jump = at; s.jumps++; } },
    advance(p, s, at) {
      while (s.next < p.hurdles.length && p.hurdles[s.next] - TOUCH_MS <= at) {
        const t = p.hurdles[s.next++];
        if (s.jump === null || s.jump > t - TOUCH_MS || s.jump + AIR_MS < t + TOUCH_MS) return false;
      }
    },
    end: () => true,
  },

  pump: {
    say: 'Pump it up', how: (p) => `${p.count} quick pumps and it flies.`, input: 'tap',
    make: ({ level, play }) => ({ count: Math.min(10 + level, Math.round((play / 1000) * 3.4)) }),
    start: () => ({ count: 0 }),
    act: (p, s) => (++s.count >= p.count ? true : undefined),
  },

  knock: {
    say: (p) => `Knock ${p.count} times`, how: 'Not once more, not once less.', input: 'tap',
    make: ({ random, level, play }) => ({ count: Math.min(whole(random, 3, 4 + Math.min(4, level)), Math.floor((play / 1000) * 2.4)) }),
    start: () => ({ count: 0 }),
    act: (p, s) => (++s.count > p.count ? false : undefined),
    end: (p, s) => s.count === p.count,
  },

  'hands-off': {
    say: 'Hands off', how: 'Whatever the button says, do not press it.', input: 'tap', time: 0.7,
    make: ({ random }) => ({ label: whole(random, 0, 5) }),
    start: () => ({}),
    act: () => false,
    end: () => true,
  },

  signal: {
    say: 'Wait for it', how: 'Press as soon as the light turns blue. Not before.', input: 'tap',
    make: ({ random, level, play }) => {
      const go = Math.round(play * (0.3 + random() * 0.4));
      return { go, window: Math.max(600, 1000 - level * 60), flicker: level > 1 ? Math.round(go * (0.35 + random() * 0.3)) : null };
    },
    start: () => ({}),
    act: (p, s, value, at) => at >= p.go,
    advance: (p, s, at) => (at > p.go + p.window ? false : undefined),
  },

  pour: {
    say: 'Fill it up', how: 'Hold to pour, let go at the orange mark.', input: 'hold',
    make: ({ random, level }) => {
      const width = Math.max(0.11, 0.2 - level * 0.013);
      return { full: Math.max(1500, 2600 - level * 150), from: 0.5 + random() * (0.42 - width), width };
    },
    start: () => ({ from: null }),
    act(p, s, value, at) {
      if (value === 1) { s.from ??= at; return undefined; }
      if (s.from === null) return undefined;
      s.level = fillAt(p, s, at);
      return s.level >= p.from && s.level <= p.from + p.width;
    },
    advance: (p, s, at) => (fillAt(p, s, at) > 1.02 ? false : undefined),
  },

  dodge: {
    ...lanes, say: 'Dodge', how: 'Move left and right. Do not get hit.',
    make: ({ random, level, play }) => {
      const times = moments(random, 2 + Math.floor(level / 2), 1200, play - 150, 720);
      const middle = whole(random, 0, times.length - 1); // at least once the middle is not safe
      return {
        fall: Math.max(950, 1500 - level * 80),
        waves: times.map((at, i) => {
          const rocks = shuffled(random, [0, 1, 2]).slice(0, level >= 2 ? 2 : 1);
          if (i === middle && !rocks.includes(1)) rocks[0] = 1;
          return { at, safe: [0, 1, 2].filter((lane) => !rocks.includes(lane)) };
        }),
      };
    },
  },

  catch: {
    ...lanes, say: 'Catch', how: 'Move left and right. Let nothing fall.',
    make: ({ random, level, play }) => {
      let lane = 1;
      return {
        fall: Math.max(950, 1600 - level * 80),
        waves: moments(random, 2 + Math.floor(level / 2), 1200, play - 150, 720).map((at) => {
          lane = oneOf(random, [0, 1, 2].filter((other) => other !== lane));
          return { at, safe: [lane] };
        }),
      };
    },
  },

  echo: {
    ...sequence, say: 'Follow the arrows', how: 'Press them in this order, from left to right.', input: 'arrows',
    make: ({ random, level }) => {
      const shown = arrows(random, 3 + Math.min(3, Math.floor(level / 2)));
      return { shown, order: shown };
    },
  },

  opposite: {
    ...sequence, say: 'Do the opposite', how: 'Press the other direction for each arrow.', input: 'arrows',
    make: ({ random, level }) => {
      const shown = arrows(random, 2 + Math.min(3, Math.floor((level + 1) / 2)));
      return { shown, order: shown.map((direction) => (direction + 2) % 4) };
    },
  },

  odd: {
    ...choice, say: 'Odd one out', how: 'One of them points another way.',
    make: ({ random, level }) => {
      const count = level < 2 ? 6 : 9;
      const turn = [180, 180, 120, 90, 90, 60, 60, 45][level] * oneOf(random, [1, -1]);
      return { glyph: whole(random, 0, 3), angle: whole(random, 0, 7) * 45, turn, count, right: whole(random, 0, count - 1) };
    },
  },

  extreme: {
    ...choice,
    say: (p) => (p.low ? 'Lowest number' : 'Highest number'), how: (p) => `Pick the ${p.low ? 'lowest' : 'highest'} of them all.`,
    make: ({ random, level }) => {
      const count = level < 2 ? 4 : 6;
      const low = level > 0 && random() < 0.5;
      const from = level < 3 ? 10 : 100 * whole(random, 1, 8);
      const numbers = new Set();
      while (numbers.size < count) numbers.add(whole(random, from, from + 89));
      const list = [...numbers];
      return { low, numbers: list, right: list.indexOf(low ? Math.min(...list) : Math.max(...list)) };
    },
  },

  sum: {
    ...choice, say: 'Quick maths', how: 'Pick the right result.', time: 1.1,
    make: ({ random, level }) => {
      const kind = level < 2 ? '+' : oneOf(random, level < 4 ? ['+', '−'] : ['+', '−', '×']);
      let a = kind === '×' ? whole(random, 3, 9) : whole(random, 4, 12 + level * 5);
      let b = kind === '×' ? whole(random, 3, 9) : whole(random, 3, 9 + level * 3);
      if (kind === '−' && b > a) [a, b] = [b, a];
      const result = { '+': a + b, '−': a - b, '×': a * b }[kind];
      const wrong = shuffled(random, [-10, -3, -2, -1, 1, 2, 3, 10].map((d) => result + d).filter((n) => n >= 0)).slice(0, 3);
      const answers = shuffled(random, [result, ...wrong]);
      return { text: `${a} ${kind} ${b}`, answers, right: answers.indexOf(result) };
    },
  },

  shape: {
    ...choice,
    say: (p) => (p.word ? 'Trust the word' : 'Trust the shape'),
    how: (p) => (p.word ? 'Pick what is written, not what is drawn.' : 'Pick what is drawn, not what is written.'),
    make: ({ random, level }) => {
      const answers = shuffled(random, [0, 1, 2, 3, 4, 5]).slice(0, 4);
      const [drawn, written] = shuffled(random, answers);
      const word = level > 1 && random() < 0.5;
      return { drawn, written, word, answers, right: answers.indexOf(word ? written : drawn) };
    },
  },

  letters: {
    ...sequence, say: 'A to Z', how: 'Pick the letters in alphabetical order.', input: 'letters', time: 1.1,
    make: ({ random, level }) => {
      const letters = shuffled(random, [...'ABCDEFGHKLMNPRSTUVWXZ']).slice(0, level < 2 ? 3 : level < 5 ? 4 : 5);
      return { letters, order: [...letters].sort().map((letter) => letters.indexOf(letter)) };
    },
  },

  memory: {
    ...choice, say: 'Remember', how: 'Look closely. One of them will be asked for.', time: 1.1,
    make: ({ random, level, play }) => {
      const count = [3, 3, 4, 4, 4, 5, 5, 6][level];
      const right = whole(random, 0, count - 1);
      return { shapes: shuffled(random, [0, 1, 2, 3, 4, 5]).slice(0, count), from: Math.round(play * 0.45), right };
    },
  },

  cups: {
    ...choice, say: 'Watch the ball', how: 'Follow the cup with the ball, then pick it.', time: 1.15,
    make: ({ random, level, play }) => {
      const from = Math.round(play * 0.66);
      const count = Math.min(3 + Math.floor(level / 2), Math.floor((from - 700) / 270));
      const start = whole(random, 0, 2);
      let right = start;
      let last = null;
      const swaps = Array.from({ length: count }, () => {
        const pair = oneOf(random, [[0, 1], [1, 2], [0, 2]].filter((other) => String(other) !== last));
        last = String(pair);
        if (pair.includes(right)) right = pair[0] === right ? pair[1] : pair[0];
        return pair;
      });
      return { start, swaps, show: 700, each: Math.floor((from - 700) / count), from, right };
    },
  },

  count: {
    ...choice, say: (p) => `Count the ${SHAPES[p.shape]}s`, how: 'Then pick the right number.', time: 1.1,
    make: ({ random, level }) => {
      const shape = whole(random, 0, 5);
      const many = whole(random, 3, 5 + Math.floor(level / 2));
      const others = Array.from({ length: 3 + level }, () => oneOf(random, [0, 1, 2, 3, 4, 5].filter((s) => s !== shape)));
      const spots = shuffled(random, Array.from({ length: 24 }, (_, i) => i));
      const things = [...Array(many).fill(shape), ...others].map((s, i) => [s, spots[i], whole(random, -9, 9), whole(random, -9, 9)]);
      const least = Math.max(1, many - whole(random, 0, 3));
      return { shape, things: shuffled(random, things), answers: [0, 1, 2, 3].map((i) => least + i), right: many - least };
    },
  },

  wires: {
    ...choice, say: 'Find the wire', how: 'Which plug lights the lamp?',
    make: ({ random, level }) => {
      const count = level < 3 ? 3 : 4;
      let ends;
      do ends = shuffled(random, [0, 1, 2, 3].slice(0, count)); while (ends.every((end, i) => end === i));
      const lamp = whole(random, 0, count - 1);
      return { ends, bends: ends.map(() => [random(), random()]), lamp, right: ends.indexOf(lamp) };
    },
  },

  switches: {
    say: 'Lights on', how: 'Switch on every lamp that is off.', input: 'choice',
    make: ({ random, level }) => {
      const count = level < 3 ? 6 : 9;
      const off = Math.min(count - 2, 3 + Math.floor(level / 2));
      return { on: shuffled(random, Array.from({ length: count }, (_, i) => i >= off)) };
    },
    start: (p) => ({ on: [...p.on] }),
    act(p, s, value) {
      if (!(value in s.on)) return undefined;
      s.on[value] = !s.on[value];
      return s.on.every(Boolean) ? true : undefined;
    },
  },
};

const DIRECTIONS = [0, 1, 2, 3]; // up, right, down, left
/** Random arrows, never three of the same in a row. */
function arrows(random, count) {
  const list = [];
  while (list.length < count) list.push(oneOf(random, DIRECTIONS.filter((d) => list.length < 2 || d !== list.at(-1) || d !== list.at(-2))));
  return list;
}

export const textOf = (text, p) => (typeof text === 'function' ? text(p) : text);

/** One player's go at one task. outcome is null until it is won (true) or lost (false). */
export class Attempt {
  constructor(id, p, play) {
    this.task = TASKS[id];
    this.p = p;
    this.play = play;
    this.s = this.task.start(p);
    this.at = 0;
    this.outcome = null;
  }

  #settle(result) {
    if (this.outcome === null && typeof result === 'boolean') this.outcome = result;
    return this.outcome;
  }

  /** Let time pass without anything being pressed. */
  advance(at) {
    if (this.outcome !== null) return this.outcome;
    this.at = clamp(at, this.at, this.play);
    return this.#settle(this.task.advance?.(this.p, this.s, this.at));
  }

  act(value, at) {
    if (this.advance(at) !== null) return this.outcome;
    return this.#settle(this.task.act(this.p, this.s, value, this.at));
  }

  /** The time is up. */
  end() {
    if (this.advance(this.play) !== null) return this.outcome;
    return this.#settle(this.task.end?.(this.p, this.s) ?? false);
  }
}
