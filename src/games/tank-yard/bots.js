// A simple computer opponent. It plays through input() like a person does.
import { BRICK, FLOOR, SHELL_SPEED, STEEL, angleDifference } from '../../../public/games/tank-yard/shared.js';

const THINK_EVERY = 8;
const SIGHT = 13;

export class TankBot {
  constructor(match, id, { skill = 0.5, random = Math.random } = {}) {
    this.match = match;
    this.id = id;
    this.skill = skill;
    this.random = random;
    this.wait = Math.floor(random() * THINK_EVERY);
    this.move = { x: 0, y: 0 };
    this.fire = false;
    this.aim = 0;
    this.aimGoal = 0;
    this.strafe = 1;
  }

  /** Call once per tick, before match.tick(). */
  update() {
    const me = this.match.players.get(this.id);
    if (!me || me.away || me.respawnIn > 0) return;
    if (this.wait-- <= 0) {
      this.wait = THINK_EVERY;
      this.think(me);
    }
    const turn = angleDifference(this.aim, this.aimGoal);
    this.aim += Math.max(-0.25, Math.min(0.25, turn));
    const onTarget = Math.abs(turn) < 0.2;
    this.match.input(this.id, { ...this.move, aim: this.aim, fire: this.fire && onTarget });
  }

  think(me) {
    const enemies = [...this.match.players.values()].filter(
      (p) => p !== me && !p.away && p.respawnIn === 0 && (me.team < 0 || p.team !== me.team),
    );
    const distanceTo = (p) => Math.hypot(p.x - me.x, p.y - me.y);
    enemies.sort((a, b) => distanceTo(a) - distanceTo(b));
    const visible = enemies.find((p) => distanceTo(p) < SIGHT && this.canSee(me, p));
    if (this.random() < 0.15) this.strafe *= -1;
    this.fire = false;
    if (visible) {
      const distance = distanceTo(visible);
      const lead = (distance / SHELL_SPEED) * this.skill * 0.13;
      const error = (this.random() - 0.5) * (1 - this.skill) * 0.9;
      this.aimGoal = error + Math.atan2(
        visible.y + visible.move.y * lead - me.y,
        visible.x + visible.move.x * lead - me.x,
      );
      this.fire = this.random() < 0.4 + this.skill * 0.5;
      if (distance < 6) {
        const side = Math.atan2(visible.y - me.y, visible.x - me.x) + (Math.PI / 2) * this.strafe;
        this.move = { x: Math.cos(side), y: Math.sin(side) };
        return;
      }
    }
    const goals = [...this.match.pickups.filter((p) => distanceTo(p) < 10), ...enemies.slice(0, 1)];
    this.move = goals.length ? this.stepTowards(me, goals[0]) : { x: 0, y: 0 };
    if (!visible) this.aimGoal = Math.atan2(this.move.y, this.move.x);
  }

  canSee(a, b) {
    const { tiles, w } = this.match.arena;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 3);
    for (let i = 1; i < steps; i++) {
      const x = a.x + ((b.x - a.x) * i) / steps;
      const y = a.y + ((b.y - a.y) * i) / steps;
      const tile = tiles[Math.floor(y) * w + Math.floor(x)];
      if (tile === STEEL || tile === BRICK) return false;
    }
    return true;
  }

  /** Breadth-first search from the goal back to the bot. */
  stepTowards(me, goal) {
    const { tiles, w } = this.match.arena;
    const start = Math.floor(me.y) * w + Math.floor(me.x);
    const end = Math.floor(goal.y) * w + Math.floor(goal.x);
    const seen = new Uint8Array(tiles.length);
    const queue = [end];
    seen[end] = 1;
    for (const index of queue) {
      for (const next of [index - 1, index + 1, index - w, index + w]) {
        if (seen[next] || tiles[next] !== FLOOR) continue;
        if (next === start) {
          const dx = (index % w) + 0.5 - me.x;
          const dy = Math.floor(index / w) + 0.5 - me.y;
          const length = Math.hypot(dx, dy) || 1;
          return { x: dx / length, y: dy / length };
        }
        seen[next] = 1;
        queue.push(next);
      }
    }
    return { x: 0, y: 0 };
  }
}
