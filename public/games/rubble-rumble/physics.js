// Shared by the server (game.js) and the browser (view.js). Both sides must
// move things identically, otherwise the player's own ship would jitter.

export const TICK_RATE = 30;
export const STEP = 1 / TICK_RATE;

export const SHIP_RADIUS = 16;
export const TURN_SPEED = 4; // rad/s
const THRUST = 460; // px/s²
const DRAG = 0.55; // share of speed lost per second
const MAX_SPEED = 430;

export const SHOT_RADIUS = 4;
export const SHOT_SPEED = 620;
export const SHOT_TICKS = Math.round(1.1 * TICK_RATE);

export const ROCK_RADIUS = [0, 20, 38, 66]; // index = size 1..3
export const PICKUP_RADIUS = 18;
export const PICKUP_TICKS = 14 * TICK_RATE;
export const PICKUP_KINDS = ['shield', 'triple', 'rapid'];

export const mod = (n, m) => ((n % m) + m) % m;

/** Shortest signed distance from b to a on an axis that wraps around. */
export const delta = (a, b, size) => mod(a - b + size / 2, size) - size / 2;

/** Moves a ship by one tick. input: { turn: -1|0|1, thrust: boolean } */
export function stepShip(ship, input, world) {
  ship.a = mod(ship.a + input.turn * TURN_SPEED * STEP, Math.PI * 2);
  if (input.thrust) {
    ship.vx += Math.cos(ship.a) * THRUST * STEP;
    ship.vy += Math.sin(ship.a) * THRUST * STEP;
  }
  ship.vx *= 1 - DRAG * STEP;
  ship.vy *= 1 - DRAG * STEP;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > MAX_SPEED) {
    ship.vx *= MAX_SPEED / speed;
    ship.vy *= MAX_SPEED / speed;
  }
  ship.x = mod(ship.x + ship.vx * STEP, world.w);
  ship.y = mod(ship.y + ship.vy * STEP, world.h);
}

/**
 * Position of a rock, shot or pickup at a tick. They never change direction,
 * so the server announces each one once and clients work out the rest.
 */
export function positionAt(thing, tick, world) {
  const t = (tick - thing.t0) * STEP;
  return {
    x: mod(thing.x + thing.vx * t, world.w),
    y: mod(thing.y + thing.vy * t, world.h),
  };
}
