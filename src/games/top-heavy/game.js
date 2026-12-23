import { TICK_RATE, secs } from '../../../public/games/top-heavy/rules.js';
import { Bot } from './bots.js';
import { Duel } from './duel.js';

const OVER_TICKS = secs(7);
const POINTS_PER_KNOCKOUT = 2;
const WINNER_BONUS = 3;

/**
 * One match of Top Heavy: several rounds in a row, points added up.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class TopHeavy {
  static id = 'top-heavy';
  static title = 'Top Heavy';
  static minPlayers = 2;
  static bots = true;
  static defaults = { rounds: 3 };

  static cleanOptions(options) {
    return { rounds: [1, 3, 5].includes(options?.rounds) ? options.rounds : TopHeavy.defaults.rounds };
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
    const bots = new Set(starters.filter((p) => p.bot).map((p) => p.id));
    this.duel = new Duel(starters.map((p) => p.id), { seed: Math.floor(this.random() * 2 ** 32), isBot: (id) => bots.has(id) });
    this.bots = [...bots].map((id) => new Bot(id, this.random));
    this.result = null;
    this.broadcast(this.#sync());
  }

  #sync() {
    return {
      k: 'sync', round: this.round, rounds: this.rounds,
      scores: Object.fromEntries(this.scores), result: this.result, ...this.duel.complete(),
    };
  }

  step() {
    if (this.result) {
      if (--this.ticksLeft > 0) return;
      if (this.round < this.rounds && this.players().length >= TopHeavy.minPlayers) this.#startRound();
      else this.finish(this.#standings());
      return;
    }
    for (const bot of this.bots) bot.think(this.duel);
    this.duel.tick();
    this.#report();
    if (this.duel.finished) this.#endRound();
  }

  #report() {
    const changes = this.duel.changes();
    if (changes) this.broadcast({ k: 'tick', ...changes });
  }

  #endRound() {
    this.result = this.duel.standings().map(({ id, place, alive, kos, sent, outlasted }) => {
      const points = outlasted + kos * POINTS_PER_KNOCKOUT + (alive ? WINNER_BONUS : 0);
      this.scores.set(id, (this.scores.get(id) ?? 0) + points);
      return { id, place, kos, sent, points };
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
    if (!this.result) this.duel.input(playerId, input);
  }

  onPlayerConnected(playerId) {
    this.#report(); // so that nothing in the full state arrives a second time
    this.sendTo(playerId, this.#sync());
  }

  /** The big screen shows every field. Nothing in it is secret. */
  onScreenConnected(screenId) {
    this.onPlayerConnected(screenId);
  }

  onPlayerRemoved(playerId) {
    this.duel.remove(playerId);
  }
}
