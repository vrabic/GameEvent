import { TICK_RATE, secs } from '../../../public/games/short-fuse/rules.js';
import { Arena } from './arena.js';
import { Bot } from './bots.js';

const OVER_TICKS = secs(6);
const POINTS_PER_KNOCKOUT = 2;
const WINNER_BONUS = 3;

/**
 * One match of Short Fuse: several rounds in a row, points added up.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class ShortFuse {
  static id = 'short-fuse';
  static title = 'Short Fuse';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 3 };

  static cleanOptions(options) {
    return { rounds: [1, 3, 5].includes(options?.rounds) ? options.rounds : ShortFuse.defaults.rounds };
  }

  stepMs = 1000 / TICK_RATE;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players; // () => current players of the room
    this.rounds = options.rounds;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.round = 0;
    this.scores = new Map();
    this.#startRound();
  }

  #startRound() {
    this.round++;
    const starters = this.players();
    for (const { id } of starters) if (!this.scores.has(id)) this.scores.set(id, 0);
    this.arena = new Arena(starters.map((p) => p.id), { seed: Math.floor(this.random() * 2 ** 32) });
    this.bots = starters.filter((p) => p.bot).map((p) => new Bot(p.id, this.random));
    this.result = null;
    this.broadcast(this.#sync());
  }

  // The complete state. Starts every round, and brings late joiners and
  // reconnecting players up to date.
  #sync() {
    return {
      k: 'sync', round: this.round, rounds: this.rounds,
      scores: Object.fromEntries(this.scores), result: this.result, ...this.arena.complete(),
    };
  }

  step() {
    if (this.result) {
      if (--this.ticksLeft > 0) return;
      if (this.round < this.rounds && this.players().length >= ShortFuse.minPlayers) this.#startRound();
      else this.finish(this.#standings());
      return;
    }
    for (const bot of this.bots) bot.think(this.arena);
    this.arena.tick();
    this.broadcast({ k: 'tick', ...this.arena.changes() });
    if (this.arena.finished) this.#endRound();
  }

  #endRound() {
    this.result = this.arena.standings().map(({ id, place, alive, kills, outlasted }) => {
      const points = outlasted + kills * POINTS_PER_KNOCKOUT + (alive ? WINNER_BONUS : 0);
      this.scores.set(id, (this.scores.get(id) ?? 0) + points);
      return { id, place, alive, kills, points };
    });
    this.ticksLeft = OVER_TICKS;
    this.broadcast({ k: 'over', result: this.result, scores: Object.fromEntries(this.scores) });
  }

  #standings() {
    return [...this.scores]
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  onInput(playerId, input) {
    this.arena.input(playerId, input);
  }

  onPlayerConnected(playerId) {
    this.sendTo(playerId, this.#sync());
  }

  /** The big screen shows the whole arena. Nothing in it is secret. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  onPlayerRemoved(playerId) {
    this.arena.remove(playerId);
  }
}
