// How balls roll and bounce. The server decides with it; the browser runs the
// same code to fill the time between two messages and to show where a shot goes.
export const TICKS = 60; // a second
export const BALL = 13;
export const HOLE = 25;
export const PORTAL = 27;
export const ARM = 10; // half the thickness of a rotor's arm
export const HUB = 20;
export const FASTEST = 1650;
export const WET_TICKS = 45;
const STILL_TICKS = 12;
const SUBSTEPS = 4;
const WALL_BOUNCE = 0.86;
const CATCH_SPEED = 780; // faster balls jump over the hole
const CLEAR_OF_TEE = 62;
const GROUND = {
  green: { grip: 230, drag: 0.55 },
  sand: { grip: 1300, drag: 2.2 },
  ice: { grip: 70, drag: 0.18 },
};

export function createBall({ tee }) {
  return {
    x: tee.x, y: tee.y, vx: 0, vy: 0,
    homeX: tee.x, homeY: tee.y, // where it last lay still
    still: STILL_TICKS,
    solid: false, // balls on the tee pass through each other
    own: false, // rolling because of its own shot, not because of a push
    warp: 0, // number of the portal it has just come out of
    wet: 0,
    sunk: false,
  };
}

export const canShoot = (ball) => ball.still >= STILL_TICKS && !ball.sunk && !ball.wet;

export function shoot(ball, angle, power) {
  const speed = FASTEST * Math.min(1, Math.max(0.03, power));
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.still = 0;
  ball.own = true;
}

const inside = (z, x, y) => (z.r !== undefined
  ? (x - z.x) ** 2 + (y - z.y) ** 2 < z.r * z.r
  : x > z.x && y > z.y && x < z.x + z.w && y < z.y + z.h);

export function onFloor({ floors }, x, y) {
  return floors.some((points) => {
    let odd = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i];
      const [bx, by] = points[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    }
    return odd;
  });
}

export function gateAt(gate, seconds) {
  const phase = ((seconds + gate.late) / gate.every) * Math.PI * 2;
  const t = (1 - Math.cos(phase)) / 2;
  const speed = (Math.sin(phase) / 2) * ((Math.PI * 2) / gate.every);
  return { x: gate.dx * t, y: gate.dy * t, vx: gate.dx * speed, vy: gate.dy * speed };
}

// Bounce off a point (px, py) of something that has the radius r and moves
// with (mx, my). Returns how hard the ball hit it, 0 for not at all.
function bounce(ball, px, py, r, back, mx = 0, my = 0) {
  let nx = ball.x - px;
  let ny = ball.y - py;
  const reach = r + BALL;
  const d2 = nx * nx + ny * ny;
  if (d2 >= reach * reach || d2 === 0) return 0;
  const d = Math.sqrt(d2);
  nx /= d;
  ny /= d;
  ball.x = px + nx * reach;
  ball.y = py + ny * reach;
  const into = (ball.vx - mx) * nx + (ball.vy - my) * ny;
  if (into >= 0) return 0;
  ball.vx -= into * (1 + back) * nx;
  ball.vy -= into * (1 + back) * ny;
  return -into;
}

function bounceLine(ball, x1, y1, x2, y2, r, mx, my) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.min(1, Math.max(0, ((ball.x - x1) * dx + (ball.y - y1) * dy) / (dx * dx + dy * dy)));
  return bounce(ball, x1 + dx * t, y1 + dy * t, r, WALL_BOUNCE, mx, my);
}

function capSpeed(ball) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed <= FASTEST) return;
  ball.vx *= FASTEST / speed;
  ball.vy *= FASTEST / speed;
}

function roll(course, ball, seconds, dt, emit) {
  let ground = GROUND.green;
  for (const z of course.zones) {
    if (!inside(z, ball.x, ball.y)) continue;
    if (z.kind === 'water') {
      ball.wet = WET_TICKS;
      ball.vx = ball.vy = 0;
      emit('splash', ball, 1);
      return;
    }
    ground = GROUND[z.kind];
  }

  // What pushes the ball, then what holds it back. On a gentle slope the
  // second is stronger, and the ball comes to rest.
  for (const b of course.belts) if (inside(b, ball.x, ball.y)) { ball.vx += b.px * dt; ball.vy += b.py * dt; }
  for (const p of course.pulls) {
    const dx = p.x - ball.x;
    const dy = p.y - ball.y;
    const d = Math.hypot(dx, dy);
    if (d >= p.r || d <= p.flat) continue;
    ball.vx += (dx / d) * p.force * dt;
    ball.vy += (dy / d) * p.force * dt;
  }
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 0) {
    const left = Math.max(0, speed - (ground.grip + ground.drag * speed) * dt) / speed;
    ball.vx *= left;
    ball.vy *= left;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  let knock = 0;
  for (const w of course.walls) {
    if (Math.min(w.x1, w.x2) - 30 > ball.x || Math.max(w.x1, w.x2) + 30 < ball.x) continue;
    if (Math.min(w.y1, w.y2) - 30 > ball.y || Math.max(w.y1, w.y2) + 30 < ball.y) continue;
    knock = Math.max(knock, bounceLine(ball, w.x1, w.y1, w.x2, w.y2, w.r));
  }
  for (const p of course.planets) knock = Math.max(knock, bounce(ball, p.x, p.y, p.r, 0.6));
  for (const g of course.gates) {
    const at = gateAt(g, seconds);
    knock = Math.max(knock, bounceLine(ball, g.x1 + at.x, g.y1 + at.y, g.x2 + at.x, g.y2 + at.y, g.r, at.vx, at.vy));
  }
  for (const r of course.rotors) {
    const dx = ball.x - r.x;
    const dy = ball.y - r.y;
    if (dx * dx + dy * dy > (r.reach + 40) ** 2) continue;
    knock = Math.max(knock, bounce(ball, r.x, r.y, HUB, WALL_BOUNCE));
    for (let i = 0; i < r.arms; i++) {
      const a = r.spin * seconds + (i / r.arms) * Math.PI * 2;
      knock = Math.max(knock, bounceLine(ball, r.x, r.y, r.x + Math.cos(a) * r.reach, r.y + Math.sin(a) * r.reach, ARM, -r.spin * dy, r.spin * dx));
    }
  }
  if (knock > 40) emit('knock', ball, knock);
  course.bumpers.forEach((b, i) => {
    if (!bounce(ball, b.x, b.y, b.r, 0.9)) return;
    const d = Math.hypot(ball.x - b.x, ball.y - b.y);
    ball.vx += ((ball.x - b.x) / d) * 260;
    ball.vy += ((ball.y - b.y) / d) * 260;
    emit('bumper', ball, i);
  });
  capSpeed(ball);

  let near = 0;
  course.portals.forEach((p, i) => {
    if ((ball.x - p.x) ** 2 + (ball.y - p.y) ** 2 > (PORTAL + (ball.warp === i + 1 ? BALL : 0)) ** 2) return;
    near = i + 1;
  });
  if (!near) ball.warp = 0;
  else if (ball.warp !== near) {
    const other = (near - 1) ^ 1; // portals are listed in pairs
    emit('portal', ball, near - 1);
    ball.x = course.portals[other].x;
    ball.y = course.portals[other].y;
    ball.warp = other + 1;
    emit('portal', ball, other);
  }

  const hx = course.hole.x - ball.x;
  const hy = course.hole.y - ball.y;
  const toHole = Math.hypot(hx, hy);
  if (toHole < HOLE + 6) {
    const now = Math.hypot(ball.vx, ball.vy);
    if (toHole < HOLE && now < CATCH_SPEED) {
      ball.sunk = true;
      ball.x = course.hole.x;
      ball.y = course.hole.y;
      ball.vx = ball.vy = 0;
      emit('sunk', ball, 1);
    } else if (toHole > 1) { // the rim pulls a little
      ball.vx += (hx / toHole) * 900 * dt;
      ball.vy += (hy / toHole) * 900 * dt;
    }
  }
}

function collide(a, b, emit) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= (BALL * 2) ** 2 || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = BALL - d / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const into = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (into <= 0) return;
  const swap = into * 0.96;
  a.vx -= swap * nx; a.vy -= swap * ny;
  b.vx += swap * nx; b.vy += swap * ny;
  if (into > 20) { a.still = Math.min(a.still, 1); b.still = Math.min(b.still, 1); }
  if (into > 40) emit('click', a, into);
}

const nothing = () => {};

/**
 * Moves all balls on by one tick, from `tick` to `tick + 1`.
 * emit(kind, ball, value) reports what happened on the way.
 */
export function stepBalls(course, balls, tick, emit = nothing, substeps = SUBSTEPS) {
  const dt = 1 / (TICKS * substeps);
  const live = balls.filter((b) => !b.sunk && !b.wet && !b.gone);
  for (let s = 0; s < substeps; s++) {
    const seconds = tick / TICKS + s * dt;
    for (const ball of live) if (!ball.sunk && !ball.wet) roll(course, ball, seconds, dt, emit);
    for (let i = 0; i < live.length; i++) {
      if (!live[i].solid || live[i].sunk || live[i].wet) continue;
      for (let j = i + 1; j < live.length; j++) if (live[j].solid && !live[j].sunk && !live[j].wet) collide(live[i], live[j], emit);
    }
  }
  for (const ball of live) {
    if (ball.sunk || ball.wet) continue;
    if (!onFloor(course, ball.x, ball.y)) goHome(ball); // squeezed through a wall: as if nothing had happened
    if (Math.hypot(ball.vx, ball.vy) > 24) ball.still = 0;
    else if (++ball.still >= STILL_TICKS) {
      ball.still = STILL_TICKS;
      ball.own = false;
      ball.homeX = ball.x;
      ball.homeY = ball.y;
    }
    if (!ball.solid && Math.hypot(ball.x - course.tee.x, ball.y - course.tee.y) > CLEAR_OF_TEE) ball.solid = true;
  }
  for (const ball of balls) if (ball.wet && !live.includes(ball) && --ball.wet === 0) goHome(ball);
}

function goHome(ball) {
  ball.x = ball.homeX;
  ball.y = ball.homeY;
  ball.vx = ball.vy = 0;
  ball.still = 0;
  ball.warp = 0;
}

// ---- balls as numbers, for the messages

const SIZE = 6;

/** Six whole numbers for ball number i. */
export function pack(i, b) {
  const flags = (b.solid ? 1 : 0) | (b.sunk ? 2 : 0) | (b.gone ? 4 : 0) | (b.own ? 8 : 0) | (b.warp << 4) | (b.wet << 8) | (b.still << 16);
  return [i, Math.round(b.x * 10), Math.round(b.y * 10), Math.round(b.vx), Math.round(b.vy), flags];
}

export function unpack(numbers) {
  const all = [];
  for (let k = 0; k + SIZE <= numbers.length; k += SIZE) {
    const [i, x, y, vx, vy, f] = numbers.slice(k, k + SIZE);
    all.push([i, {
      x: x / 10, y: y / 10, vx, vy, homeX: x / 10, homeY: y / 10,
      solid: Boolean(f & 1), sunk: Boolean(f & 2), gone: Boolean(f & 4), own: Boolean(f & 8),
      warp: (f >> 4) & 15, wet: (f >> 8) & 255, still: (f >> 16) & 255,
    }]);
  }
  return all;
}
