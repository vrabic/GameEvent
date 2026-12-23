// How cars move. The server runs this for real; the browser runs the same code
// ahead of the server, so that steering responds at once despite the distance.

import { pointAt } from './tracks.js';

export const STEP_MS = 33;
const DT = STEP_MS / 1000;

export const LEFT = 1;
export const RIGHT = 2;
export const GAS = 4;
export const BRAKE = 8;
export const NITRO = 16;
export const RESET = 32;
export const ALL_KEYS = 63;

export const CAR_RADIUS = 15;
export const MAX_NITROS = 3;
export const FALL_TICKS = 30;
const RESET_TICKS = 14;
const GHOST_TICKS = 50; // after a reset, others cannot touch you
const NITRO_TICKS = 36;
const PAD_TICKS = 16;
const PAD_RADIUS = 46;

const TOP = 470;
const THRUST = 560;
const WINDOW = 30; // samples to look ahead and back for progress along the lap
const LOST_TICKS = 75;

export function createCar(track, slot) {
  const row = Math.floor(slot / 4);
  const back = 3 + row * 4 + (slot % 2) * 2;
  const { x, y, rot } = pointAt(track, -back, ((slot % 4) - 1.5) * 46);
  return {
    x, y, a: rot, vx: 0, vy: 0,
    bits: 0, // keys held during the last step
    nitros: 1, boost: 0, fall: 0, ghost: 0,
    prog: -back, // samples travelled since the start line
    off: false, lost: 0, // away from the part of the lap where it should be
    bump: 0, // strength of the last hit, for effects only
    gone: false,
  };
}

/** Distance from a point to the edge of a solid, and the direction away from it. */
export function awayFrom(solid, x, y) {
  const dx = x - solid.x;
  const dy = y - solid.y;
  const u = dx * solid.cos + dy * solid.sin;
  const v = dy * solid.cos - dx * solid.sin;
  let ex = u - Math.max(-solid.hx, Math.min(solid.hx, u));
  let ey = v - Math.max(-solid.hy, Math.min(solid.hy, v));
  let d = Math.hypot(ex, ey);
  if (d < 1e-6) { // the centre is inside the box: leave through the nearest side
    const outX = solid.hx - Math.abs(u);
    const outY = solid.hy - Math.abs(v);
    if (outX < outY) { ex = u < 0 ? -1 : 1; ey = 0; d = -outX; } else { ex = 0; ey = v < 0 ? -1 : 1; d = -outY; }
  } else { ex /= d; ey /= d; }
  return { d: d - solid.r, nx: ex * solid.cos - ey * solid.sin, ny: ex * solid.sin + ey * solid.cos };
}

function respawn(track, car) {
  const { x, y, rot } = pointAt(track, car.prog);
  Object.assign(car, { x, y, a: rot, vx: 0, vy: 0, boost: 0, fall: 0, ghost: GHOST_TICKS, off: false, lost: 0 });
}

function stepCar(track, car, bits) {
  const pressed = bits & ~car.bits;
  car.bits = bits;
  car.bump = 0;
  if (car.ghost > 0) car.ghost--;

  if (car.fall > 0) {
    car.x += car.vx * DT;
    car.y += car.vy * DT;
    if (--car.fall === 0) respawn(track, car);
    return;
  }
  if (pressed & RESET && !car.ghost) {
    car.fall = RESET_TICKS;
    car.vx = car.vy = 0;
    return;
  }

  // Where on the table are we?
  const { n } = track;
  const here = ((car.prog % n) + n) % n;
  let any = Infinity;
  let near = Infinity;
  let delta = 0;
  for (let i = 0; i < n; i++) {
    const d = (track.x[i] - car.x) ** 2 + (track.y[i] - car.y) ** 2;
    if (d < any) any = d;
    let o = i - here;
    if (o > n / 2) o -= n; else if (o < -n / 2) o += n;
    if (o >= -WINDOW && o <= WINDOW && d < near) { near = d; delta = o; }
  }
  const onRoad = any <= track.half ** 2;
  car.off = near > (track.half * 2.4) ** 2 || (onRoad && near > (track.half + 50) ** 2);
  if (car.off) {
    if (++car.lost > LOST_TICKS) { respawn(track, car); return; }
  } else {
    car.lost = 0;
    car.prog += delta;
  }

  let grip = onRoad ? 7 : 4.5;
  let top = onRoad ? TOP : TOP * 0.55;
  for (const s of track.spills) {
    if ((s.x - car.x) ** 2 + (s.y - car.y) ** 2 > s.r ** 2) continue;
    if (s.kind === 'slick') grip = 0.7; else top = TOP * 0.45;
  }
  for (const p of track.pads) {
    if ((p.x - car.x) ** 2 + (p.y - car.y) ** 2 < PAD_RADIUS ** 2) car.boost = Math.max(car.boost, PAD_TICKS);
  }
  if (pressed & NITRO && car.nitros > 0 && car.boost < PAD_TICKS) { car.nitros--; car.boost = NITRO_TICKS; }
  let thrust = THRUST;
  if (car.boost > 0) { car.boost--; top *= 1.45; thrust *= 2; }

  let cos = Math.cos(car.a);
  let sin = Math.sin(car.a);
  let forward = car.vx * cos + car.vy * sin;
  const steer = (bits & RIGHT ? 1 : 0) - (bits & LEFT ? 1 : 0);
  const speed = Math.abs(forward);
  const rate = Math.min(1, speed / 130) * (3.7 - Math.min(1, speed / 650) * 0.9);
  car.a += steer * rate * (forward < 0 ? -1 : 1) * DT;
  cos = Math.cos(car.a);
  sin = Math.sin(car.a);
  forward = car.vx * cos + car.vy * sin;
  let sideways = car.vy * cos - car.vx * sin;

  if (bits & BRAKE) forward -= (forward > 0 ? 1000 : 380) * DT;
  else if (bits & GAS || car.boost > 0) forward += thrust * DT;
  else forward -= forward * 0.9 * DT;
  // Drag grows with speed, so a car settles at the top speed of its surface.
  if (forward > top) forward -= (forward - top) * 3.5 * DT;
  forward -= forward * (thrust / top) * 0.55 * Math.min(1, (speed / top) ** 2) * DT;
  forward = Math.max(forward, -170);
  sideways *= Math.exp(-grip * DT);
  car.vx = forward * cos - sideways * sin;
  car.vy = forward * sin + sideways * cos;
  car.x += car.vx * DT;
  car.y += car.vy * DT;

  for (const s of track.solids) {
    if ((s.x - car.x) ** 2 + (s.y - car.y) ** 2 > (s.reach + CAR_RADIUS) ** 2) continue;
    const { d, nx, ny } = awayFrom(s, car.x, car.y);
    if (d >= CAR_RADIUS) continue;
    car.x += nx * (CAR_RADIUS - d);
    car.y += ny * (CAR_RADIUS - d);
    const into = car.vx * nx + car.vy * ny;
    if (into < 0) {
      car.vx -= nx * into * 1.4;
      car.vy -= ny * into * 1.4;
      car.bump = Math.max(car.bump, -into);
    }
  }

  if (car.x < 0 || car.y < 0 || car.x > track.w || car.y > track.h) car.fall = FALL_TICKS;
}

const solidToOthers = (car) => !car.gone && !car.fall && !car.ghost;

function bumpCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (!solidToOthers(a)) continue;
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (!solidToOthers(b)) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= CAR_RADIUS * 2) continue;
      const nx = d ? dx / d : 1;
      const ny = d ? dy / d : 0;
      const push = (CAR_RADIUS * 2 - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (closing <= 0) continue;
      const hit = closing * 0.8;
      a.vx -= nx * hit; a.vy -= ny * hit;
      b.vx += nx * hit; b.vy += ny * hit;
      a.bump = Math.max(a.bump, closing);
      b.bump = Math.max(b.bump, closing);
    }
  }
}

/** Move all cars one step. keys(car, index) returns the keys held for a car. */
export function stepWorld(track, cars, keys) {
  cars.forEach((car, i) => { if (!car.gone) stepCar(track, car, keys(car, i)); });
  bumpCars(cars);
}

// ---- cars as a flat list of whole numbers, eight for each car

export function pack(cars) {
  const out = [];
  for (const c of cars) {
    const turn = c.a % (Math.PI * 2);
    out.push(
      Math.round(c.x * 4), Math.round(c.y * 4), Math.round(turn * 1000), Math.round(c.vx), Math.round(c.vy),
      c.bits + c.nitros * 64 + (c.gone ? 256 : 0), c.boost + c.fall * 64 + c.ghost * 4096, c.prog,
    );
  }
  return out;
}

export function unpack(list) {
  const cars = [];
  for (let i = 0; i < list.length; i += 8) {
    const [x, y, a, vx, vy, keys, timers, prog] = list.slice(i, i + 8);
    cars.push({
      x: x / 4, y: y / 4, a: a / 1000, vx, vy,
      bits: keys & 63, nitros: (keys >> 6) & 3, gone: Boolean(keys & 256),
      boost: timers & 63, fall: (timers >> 6) & 63, ghost: timers >> 12, prog,
      off: false, lost: 0, bump: 0,
    });
  }
  return cars;
}
