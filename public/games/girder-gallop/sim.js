// How a runner moves. The browser runs this for its own player at once, and the
// server runs the same steps again with the same keys. For both to agree to the
// last digit there is no Math.sin and no randomness in here: every obstacle is
// a plain function of the tick.

export const TICKS_PER_SECOND = 60;
const DT = 1 / TICKS_PER_SECOND;

export const LEFT = 1;
export const RIGHT = 2;
export const JUMP = 4;
export const ALL_KEYS = 7;

export const HALF = 13; // half the width of a runner
export const TALL = 46;
export const ABYSS = 330; // falling below this height is a fall
export const DEAD_TICKS = 36;
export const CRACK_TICKS = 26; // a plank holds this long after the first touch
const PLANK_BACK = 170;

const RUN = 320;
const GRAVITY = 2200;
const LEAP = 780;
const LEAP_CUT = 0.45; // letting go early makes a small jump
const FASTEST_FALL = 950;
const LATE_JUMP = 6; // ticks after leaving an edge in which a jump still works
const EARLY_JUMP = 8; // ticks a jump is remembered before landing
const STEP_UP = 14;
const STUN_TICKS = 20;
const TOUGH_TICKS = 45; // after a knock, no second one

/** Swings between -1 and 1 like a sine, once per whole number of t. */
export function wave(t) {
  const u = (t - Math.floor(t)) * 2;
  return u < 1 ? 4 * u * (1 - u) : -4 * (u - 1) * (2 - u);
}
const cycle = (part, n) => {
  const t = n / part.period + (part.phase ?? 0);
  return (t - Math.floor(t)) * part.period;
};

/** Left edge and top of a platform. Only movers ever change place. */
export const leftOf = (p, n) => (p.k === 'mover' && p.dx ? p.x + p.dx * wave(n / p.period + p.phase) : p.x);
export const topOf = (p, n) => (p.k === 'mover' && p.dy ? p.y + p.dy * wave(n / p.period + p.phase) : p.y);

/** Whether a light bridge, live wire or steam vent is switched on. */
export const isOn = (p, n) => !p.period || cycle(p, n) < p.on;
/** Ticks until it changes. */
export function untilSwitch(p, n) {
  const c = cycle(p, n);
  return c < p.on ? p.on - c : p.period - c;
}

/** Centre of a wrecking ball. */
export function ballAt(p, n) {
  const a = p.swing * wave(n / p.period + p.phase);
  const a2 = a * a;
  const sin = a * (1 - (a2 / 6) * (1 - (a2 / 20) * (1 - a2 / 42)));
  return { x: p.x + p.len * sin, y: p.y + p.len * Math.sqrt(1 - sin * sin) };
}
/** Centres of the barrels on the way at the moment. They roll from right to left. */
export function barrelsAt(p, n) {
  const list = [];
  const first = cycle(p, n) * p.v * DT;
  for (let way = first; way < p.w; way += p.period * p.v * DT) list.push({ x: p.x + p.w - way, y: p.y - p.r });
  return list;
}
/** Lower edge of a press: up, a short tremble, down, up again. */
export function pressAt(p, n) {
  const c = cycle(p, n);
  const down = p.period - 62;
  if (c < down) return p.y;
  if (c < down + 6) return p.y + (p.drop * (c - down)) / 6;
  if (c < down + 22) return p.y + p.drop;
  return p.y + p.drop * (1 - (c - down - 22) / 40);
}
export const pressTrembles = (p, n) => { const left = p.period - 62 - cycle(p, n); return left > 0 && left < 26; };

const isFloor = { block: true, girder: true, mover: true, light: true, plank: true, belt: true };

export function createRunner(course) {
  return {
    x: course.flags[0], y: 0, vx: 0, vy: 0,
    keys: 0, face: 1, ground: -1, late: 0, early: 0, rising: false,
    stun: 0, tough: 0, dead: 0, falls: 0,
    flag: 0, // the last checkpoint reached
    best: 0, // furthest point reached standing
    done: 0, // tick of crossing the finish line
    cracks: {}, // plank => tick at which this runner first stepped on it
    event: '', // what happened in this step, for sounds and effects only
  };
}

// ---- a runner as a flat list, exact enough to go on from

const FIELDS = ['x', 'y', 'vx', 'vy', 'keys', 'face', 'ground', 'late', 'early', 'rising', 'stun', 'tough', 'dead', 'falls', 'flag', 'best', 'done', 'cracks'];
export const packRunner = (r) => FIELDS.map((f) => (f === 'cracks' ? { ...r.cracks } : r[f]));
export const unpackRunner = (list) => ({ ...Object.fromEntries(FIELDS.map((f, i) => [f, list[i]])), event: '' });

function plankHolds(r, i, n) {
  const since = n - (r.cracks[i] ?? -1e9);
  return since < CRACK_TICKS || since > PLANK_BACK;
}

function carries(p, i, r, n) {
  if (p.k === 'light') return isOn(p, n);
  if (p.k === 'plank') return plankHolds(r, i, n);
  return true;
}

function die(r) {
  r.dead = DEAD_TICKS;
  r.falls++;
  r.stun = r.tough = 0;
  r.ground = -1;
  r.event = 'fall';
}

function hit(r, fromX) {
  if (r.tough) return;
  r.vx = r.x < fromX ? -430 : 430;
  r.vy = -400;
  r.ground = -1;
  r.late = 0;
  r.rising = false;
  r.stun = STUN_TICKS;
  r.tough = TOUGH_TICKS;
  r.event = 'hit';
}

/** Move a runner through tick n. */
export function step(course, r, keys, n) {
  r.event = '';
  const pressed = keys & ~r.keys & JUMP;
  r.keys = keys;
  if (r.dead) {
    if (--r.dead === 0) {
      Object.assign(r, { x: course.flags[course.fromStart ? 0 : r.flag], y: 0, vx: 0, vy: 0, face: 1, early: 0, late: 0, cracks: {} });
      r.event = 'back';
    }
    return;
  }
  const { parts } = course;
  r.early = pressed ? EARLY_JUMP : Math.max(0, r.early - 1);
  if (r.tough) r.tough--;
  if (r.stun) { r.stun--; keys = 0; }

  // What is underfoot takes the runner along.
  let carried = 0;
  const floor = parts[r.ground];
  if (floor?.k === 'mover') {
    carried = leftOf(floor, n) - leftOf(floor, n - 1);
    r.x += carried;
    r.y = topOf(floor, n);
  } else if (floor?.k === 'belt') r.x += floor.v * DT;

  const way = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0);
  if (way) r.face = way;
  const want = way * RUN;
  const pull = (r.ground >= 0 ? (way ? 2700 : 3200) : way ? 1900 : r.stun ? 300 : 1100) * DT;
  r.vx += Math.max(-pull, Math.min(pull, want - r.vx));

  if (r.ground >= 0) r.late = LATE_JUMP; else if (r.late) r.late--;
  if (r.early && r.late && !r.stun) {
    r.vy = -LEAP;
    r.vx += carried * TICKS_PER_SECOND * 0.8 + (floor?.k === 'belt' ? floor.v * 0.6 : 0);
    r.early = r.late = 0;
    r.ground = -1;
    r.rising = true;
    r.event = 'jump';
  }
  if (r.rising && r.vy < 0 && !(keys & JUMP)) { r.vy *= LEAP_CUT; r.rising = false; }
  if (r.vy >= 0) r.rising = false;
  r.vy = Math.min(FASTEST_FALL, r.vy + GRAVITY * DT);

  const near = course.near(r.x);
  for (const i of near) {
    const p = parts[i];
    if (p.k === 'vent' && r.x > p.x && r.x < p.x + p.w && r.y > p.y && isOn(p, n)) {
      r.vy = Math.max(-470, r.vy - 5200 * DT);
      r.rising = false;
    }
  }

  // Sideways, against walls.
  r.x += r.vx * DT;
  for (const i of near) {
    const p = parts[i];
    if (p.k !== 'block' || r.y <= p.y + 0.01 || r.y - TALL >= p.y + p.h) continue;
    if (r.x + HALF <= p.x || r.x - HALF >= p.x + p.w) continue;
    if (r.y <= p.y + STEP_UP && r.vy >= 0) { r.y = p.y; continue; } // just made it over the edge
    if (r.x < p.x + p.w / 2) { r.x = p.x - HALF; r.vx = Math.min(0, r.vx); } else { r.x = p.x + p.w + HALF; r.vx = Math.max(0, r.vx); }
  }

  // Up and down, landing on whatever lies between here and there.
  const before = r.y;
  const stood = r.ground;
  r.y += r.vy * DT;
  r.ground = -1;
  if (r.vy >= 0) {
    for (const i of near) {
      const p = parts[i];
      if (!isFloor[p.k] || !carries(p, i, r, n)) continue;
      const top = topOf(p, n);
      const left = leftOf(p, n);
      const was = i === stood ? top : topOf(p, n - 1);
      if (r.x + HALF - 3 <= left || r.x - HALF + 3 >= left + p.w || before > was + 0.01 || r.y < top) continue;
      if (r.ground >= 0 && topOf(parts[r.ground], n) <= top) continue;
      r.ground = i;
    }
    if (r.ground >= 0) {
      if (stood < 0 && r.vy > 250) r.event = 'land';
      r.y = topOf(parts[r.ground], n);
      r.vy = 0;
      if (parts[r.ground].k === 'plank' && !(n - (r.cracks[r.ground] ?? -1e9) < CRACK_TICKS)) { r.cracks[r.ground] = n; r.event = 'crack'; }
    }
  } else {
    for (const i of near) {
      const p = parts[i];
      if (p.k !== 'block' || r.x + HALF <= p.x || r.x - HALF >= p.x + p.w) continue;
      const under = p.y + p.h;
      if (before - TALL >= under && r.y - TALL < under) { r.y = under + TALL; r.vy = 0; }
    }
  }

  for (const i of near) {
    const p = parts[i];
    if (p.k === 'spring') {
      if (r.vy >= 0 && Math.abs(r.x - p.x) < 40 && r.y > p.y - 16 && r.y <= p.y + 1) {
        r.vy = -p.power;
        r.ground = -1;
        r.late = 0;
        r.rising = false;
        r.event = 'spring';
      }
    } else if (p.k === 'wire') {
      if (isOn(p, n) && r.x + HALF > p.x + 4 && r.x - HALF < p.x + p.w - 4 && r.y > p.y - p.h + 6 && r.y - TALL < p.y) return die(r);
    } else if (p.k === 'press') {
      const edge = pressAt(p, n);
      if (r.x + HALF > p.x + 5 && r.x - HALF < p.x + p.w - 5 && r.y - TALL + 4 < edge) return die(r);
    } else if (p.k === 'ball') {
      const b = ballAt(p, n);
      if (touches(r, b, p.r)) hit(r, b.x);
    } else if (p.k === 'barrels') {
      for (const b of barrelsAt(p, n)) if (touches(r, b, p.r)) hit(r, b.x);
    }
  }

  if (r.y > ABYSS) { if (r.done) { r.x = course.finish + 120; r.y = 0; r.vy = 0; } else die(r); return; }
  if (r.ground < 0) return;
  r.best = Math.max(r.best, r.x);
  while (r.flag + 1 < course.flags.length && r.x >= course.flags[r.flag + 1] - 30) { r.flag++; if (!r.event) r.event = 'flag'; }
  if (!r.done && r.x >= course.finish) { r.done = n; r.event = 'done'; }
}

function touches(r, b, radius) {
  const dx = b.x - Math.max(r.x - HALF, Math.min(r.x + HALF, b.x));
  const dy = b.y - Math.max(r.y - TALL, Math.min(r.y, b.y));
  return dx * dx + dy * dy < (radius - 3) * (radius - 3);
}
