// Computer pilots.

import { ROCK_RADIUS, SHOT_SPEED, delta, positionAt } from '../../../public/games/rubble-rumble/physics.js';

/** Decides what a bot presses now. skill: 0 (sleepy) to 1 (sharp). */
export function botInput(arena, id, skill = 0.5) {
  const me = arena.players.get(id);
  if (!me?.alive || arena.phase !== 'play') return { turn: 0, thrust: false, fire: false };
  const { world, tickNo } = arena;
  const from = (o) => {
    const x = delta(o.x, me.x, world.w);
    const y = delta(o.y, me.y, world.h);
    return { x, y, d: Math.hypot(x, y), vx: o.vx - me.vx, vy: o.vy - me.vy };
  };

  // A rock that comes too close within the next second goes first.
  let danger = null;
  for (const r of arena.rocks.values()) {
    const o = from({ ...positionAt(r, tickNo, world), vx: r.vx, vy: r.vy });
    const speed2 = o.vx ** 2 + o.vy ** 2 || 1;
    const t = Math.min(1, Math.max(0, -(o.x * o.vx + o.y * o.vy) / speed2));
    const gap = Math.hypot(o.x + o.vx * t, o.y + o.vy * t) - ROCK_RADIUS[r.size];
    if (gap < 40 && (!danger || o.d < danger.d)) danger = o;
  }

  let target = danger;
  if (!target) {
    for (const p of arena.players.values()) {
      if (p === me || !p.alive) continue;
      const o = from(p);
      if (!target || o.d < target.d) target = o;
    }
  }
  if (!target) return { turn: 1, thrust: false, fire: true };

  const lead = target.d / SHOT_SPEED;
  const wobble = Math.sin(tickNo / 17 + me.id * 2.4) * (1 - skill) * 0.5;
  const aim = Math.atan2(target.y + target.vy * lead, target.x + target.vx * lead) + wobble;
  const off = delta(aim, me.a, Math.PI * 2);
  return {
    turn: Math.abs(off) < 0.08 ? 0 : Math.sign(off),
    thrust: danger ? Math.abs(off) > 2 : target.d > 260 && Math.abs(off) < 0.6,
    fire: Math.abs(off) < 0.2 && target.d < 620 && (tickNo + me.id * 13) % 60 < 15 + skill * 45,
  };
}
