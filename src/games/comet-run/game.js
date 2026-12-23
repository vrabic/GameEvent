import { Arena } from './arena.js';
import { steerBot } from './bots.js';

const STEP_MS = 66;
const COUNTDOWN_TICKS = Math.round(3000 / STEP_MS);
const ROUND_OVER_TICKS = Math.round(4500 / STEP_MS);
const WINNER_BONUS = 2;

/**
 * One match of Comet Run: several rounds in a row, points added up.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class CometRun {
  static id = 'comet-run';
  static title = 'Comet Run';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 5 };

  static cleanOptions(options) {
    return { rounds: [3, 5, 10].includes(options?.rounds) ? options.rounds : CometRun.defaults.rounds };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players; // () => current players of the room
    this.rounds = options.rounds;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.round = 0;
    this.scores = new Map();
    this.gone = new Set();
    this.#startRound();
  }

  #startRound() {
    this.round++;
    const starters = this.players();
    this.riderIds = starters.map((p) => p.id);
    this.bots = starters.flatMap((p, i) => (p.bot ? [i] : []));
    for (const id of this.riderIds) if (!this.scores.has(id)) this.scores.set(id, 0);
    this.arena = new Arena(starters.length, { random: this.random });
    this.phase = 'countdown';
    this.ticksLeft = COUNTDOWN_TICKS;
    this.broadcast(this.#sync());
  }

  // The complete state of the round. Starts every round, and brings late
  // joiners and reconnecting players up to date.
  #sync() {
    const { w, h, tick, inset, riders } = this.arena;
    return {
      k: 'sync',
      phase: this.phase,
      ms: Math.max(0, this.ticksLeft ?? 0) * STEP_MS,
      round: this.round,
      rounds: this.rounds,
      step: STEP_MS,
      w, h, n: tick, inset,
      riders: riders.map((r, i) => ({
        id: this.riderIds[i],
        alive: r.alive,
        dir: r.dir,
        charges: r.charges,
        trail: r.alive ? corners(r.trail) : [],
      })),
      scores: Object.fromEntries(this.scores),
      over: this.phase === 'over' ? this.lastOver : null,
    };
  }

  step() {
    if (this.phase === 'countdown') {
      if (--this.ticksLeft <= 0) { this.phase = 'racing'; this.broadcast({ k: 'go' }); }
      return;
    }
    if (this.phase === 'over') {
      if (--this.ticksLeft > 0) return;
      if (this.round < this.rounds && this.players().length >= CometRun.minPlayers) this.#startRound();
      else this.finish(this.#standings());
      return;
    }
    for (const index of this.bots) {
      const before = this.arena.riders[index].charges;
      steerBot(this.arena, index, this.random);
      if (this.arena.riders[index].charges !== before) this.#announceBoost(index);
    }
    const { moves, dead } = this.arena.step();
    const message = { k: 'tick', n: this.arena.tick, m: moves };
    if (dead.length) message.d = dead;
    if (this.arena.inset) message.i = this.arena.inset;
    this.broadcast(message);
    if (this.arena.alive.length <= 1) this.#endRound();
  }

  // One point for every rider that crashed before you, plus a bonus for
  // being the only one left.
  #endRound() {
    const { riders, alive } = this.arena;
    const gained = {};
    riders.forEach((r, i) => {
      const lasted = r.alive ? Infinity : r.diedAt;
      let points = riders.filter((o) => !o.alive && o.diedAt < lasted).length;
      if (r.alive) points += WINNER_BONUS;
      gained[this.riderIds[i]] = points;
      this.scores.set(this.riderIds[i], this.scores.get(this.riderIds[i]) + points);
    });
    this.phase = 'over';
    this.ticksLeft = ROUND_OVER_TICKS;
    this.lastOver = { winner: alive.length ? this.riderIds[alive[0].index] : null, gained };
    this.broadcast({ k: 'over', ...this.lastOver, n: this.arena.tick, scores: Object.fromEntries(this.scores) });
  }

  // Everyone who rode, also those whose connection is down right now.
  #standings() {
    return [...this.scores]
      .filter(([id]) => !this.gone.has(id))
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  #announceBoost(index) {
    this.broadcast({ k: 'boost', r: index, charges: this.arena.riders[index].charges });
  }

  onInput(playerId, input) {
    const index = this.riderIds.indexOf(playerId);
    if (index < 0 || this.phase === 'over') return;
    if (input.boost === true) {
      if (this.phase === 'racing' && this.arena.boost(index)) this.#announceBoost(index);
    } else {
      this.arena.turn(index, input.dir);
    }
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    this.sendTo(playerId, this.#sync());
  }

  /** A big screen was opened while the match is running. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  /** A player left for good. Their comet flies on straight until it crashes. */
  onPlayerRemoved(playerId) {
    this.gone.add(playerId);
  }
}

// Drop the cells between two corners; the client draws straight lines anyway.
export function corners(trail) {
  const out = trail.slice(0, 2);
  for (let i = 2; i < trail.length - 2; i += 2) {
    const straight = (trail[i] - trail[i - 2]) === (trail[i + 2] - trail[i])
      && (trail[i + 1] - trail[i - 1]) === (trail[i + 3] - trail[i + 1]);
    if (!straight) out.push(trail[i], trail[i + 1]);
  }
  if (trail.length > 2) out.push(...trail.slice(-2));
  return out;
}
