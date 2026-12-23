// Court geometry and ball movement. Runs unchanged on the server (the truth)
// and in the browser (to predict what happens between two server updates).
//
// The court is a SIZE x SIZE square. Side 0 is the bottom, then clockwise:
// 1 left, 2 top, 3 right. Every side works in its own local frame:
//   u = position along the wall, left to right as its defenders see it
//   d = distance from the wall into the court
// so all sides share one piece of code and are exactly equivalent.

export const SIZE = 1000;
export const BALL_R = 11;
export const PADDLE_T = 10; // thickness
export const ROWS = 5; // teammates stand in staggered rows, so paddles never hide each other
export const TEAMS = ['Orange', 'Mint', 'Blue', 'Violet']; // by side
export const CORNER = 110; // solid corner blocks, only when all four sides are defended
export const PADDLE_SPEED = 1150; // units per second
export const START_SPEED = 400;
export const MAX_SPEED = 880;
export const SPEED_UP = 1.045; // per paddle hit
const MAX_ANGLE = (56 * Math.PI) / 180;
const STEP = 1 / 120;

export const rowDepth = (row) => 28 + row * 16;

/** Paddle length by number of teammates: more hands, shorter paddles. */
export function paddleLength(teammates, corner) {
  const share = [0.25, 0.17, 0.135, 0.115, 0.1][teammates - 1] ?? 0.5 / teammates;
  return Math.round((SIZE - 2 * corner) * share);
}

export function clampPaddle(u, length, corner) {
  const min = corner + length / 2;
  return Math.min(SIZE - min, Math.max(min, u));
}

/** Rotates a vector by `turns` clockwise quarter turns (y points down). */
export function rotate(x, y, turns) {
  switch (((turns % 4) + 4) % 4) {
    case 1: return [-y, x];
    case 2: return [-x, -y];
    case 3: return [y, -x];
    default: return [x, y];
  }
}

const HALF = SIZE / 2;

export function toLocal(side, x, y) {
  const [rx, ry] = rotate(x - HALF, y - HALF, -side);
  return [rx + HALF, HALF - ry];
}

export function toWorld(side, u, d) {
  const [rx, ry] = rotate(u - HALF, HALF - d, side);
  return [rx + HALF, ry + HALF];
}

/**
 * Moves one ball by dt seconds.
 * ball:    { x, y, vx, vy, last }  last = side that touched it last, or null
 * paddles: [{ id, side, row, u, length }]
 * court:   { sides: [defended sides], corner }
 * Returns { hits: [paddle ids], out: side it left through, or null }.
 */
export function moveBall(ball, dt, paddles, court) {
  const hits = [];
  let left = dt;
  while (left > 1e-9) {
    const step = Math.min(STEP, left);
    left -= step;
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;
    if (court.corner) bounceOffCorners(ball, court.corner);
    for (let side = 0; side < 4; side++) {
      const [u, d] = toLocal(side, ball.x, ball.y);
      if (d > 140) continue;
      if (!court.sides.includes(side)) {
        bounceOffWall(ball, side, u, d);
        continue;
      }
      const paddle = paddleHit(ball, side, u, d, paddles);
      if (paddle) hits.push(paddle.id);
      else if (d < -BALL_R) return { hits, out: side };
    }
  }
  return { hits, out: null };
}

function localVelocity(ball, side) {
  const [vu, down] = rotate(ball.vx, ball.vy, -side);
  return [vu, -down];
}

function setLocalVelocity(ball, side, vu, vd) {
  [ball.vx, ball.vy] = rotate(vu, -vd, side);
}

function bounceOffWall(ball, side, u, d) {
  const [vu, vd] = localVelocity(ball, side);
  if (d >= BALL_R || vd >= 0) return;
  setLocalVelocity(ball, side, vu, -vd);
  [ball.x, ball.y] = toWorld(side, u, BALL_R);
}

function paddleHit(ball, side, u, d, paddles) {
  const [, vd] = localVelocity(ball, side);
  if (vd >= 0) return null; // already on its way back in
  for (const p of paddles) {
    if (p.side !== side) continue;
    if (Math.abs(d - rowDepth(p.row)) > PADDLE_T / 2 + BALL_R) continue;
    const reach = p.length / 2 + BALL_R * 0.8;
    const offset = (u - p.u) / reach;
    if (Math.abs(offset) > 1) continue;
    // Where the ball meets the paddle decides the angle, so players can aim.
    const angle = offset * MAX_ANGLE;
    const speed = Math.min(MAX_SPEED, Math.hypot(ball.vx, ball.vy) * SPEED_UP);
    setLocalVelocity(ball, side, Math.sin(angle) * speed, Math.cos(angle) * speed);
    ball.last = side;
    return p;
  }
  return null;
}

function bounceOffCorners(ball, corner) {
  // Mirror into the top left quarter, where the block is [0..corner]².
  const mx = ball.x > HALF ? -1 : 1;
  const my = ball.y > HALF ? -1 : 1;
  const x = mx > 0 ? ball.x : SIZE - ball.x;
  const y = my > 0 ? ball.y : SIZE - ball.y;
  const dx = x - Math.min(x, corner);
  const dy = y - Math.min(y, corner);
  if (dx * dx + dy * dy >= BALL_R * BALL_R) return;

  const speed = Math.hypot(ball.vx, ball.vy);
  let vx = ball.vx * mx;
  let vy = ball.vy * my;
  // Leave through the nearer face.
  if (x > y) {
    vx = Math.abs(vx);
    ball.x = mx > 0 ? corner + BALL_R : SIZE - corner - BALL_R;
  } else {
    vy = Math.abs(vy);
    ball.y = my > 0 ? corner + BALL_R : SIZE - corner - BALL_R;
  }
  // Never almost parallel to a wall, or a ball could rattle between two blocks for ages.
  const min = speed * 0.25;
  if (Math.abs(vx) < min) vx = min * (vx < 0 ? -1 : 1);
  if (Math.abs(vy) < min) vy = min * (vy < 0 ? -1 : 1);
  const scale = speed / Math.hypot(vx, vy);
  ball.vx = vx * scale * mx;
  ball.vy = vy * scale * my;
}
