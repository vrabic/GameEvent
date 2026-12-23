import { SnakeArena, TICKS_PER_SECOND } from './arena.js';
import { chooseTurn } from './bots.js';

const OVER_TICKS = 6 * TICKS_PER_SECOND; // how long the final standings stay up
const MINUTES = [2, 3, 5];

/**
 * One timed match of Snake Arena. Crashed snakes come back, so nobody has to
 * sit out, and latecomers can join at any moment.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class SnakeArenaGame {
  static id = 'snake-arena';
  static title = 'Snake Arena';
  static minPlayers = 2;
  static bots = true;
  static defaults = { minutes: 3 };

  static cleanOptions(options) {
    return { minutes: MINUTES.includes(options?.minutes) ? options.minutes : SnakeArenaGame.defaults.minutes };
  }

  stepMs = 1000 / TICKS_PER_SECOND;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.overTicks = OVER_TICKS;
    this.arena = new SnakeArena({ players: players(), roundSeconds: options.minutes * 60, random });
    this.broadcast(this.#sync());
  }

  #sync() {
    return { k: 'sync', ...this.arena.state() };
  }

  step() {
    if (this.arena.phase === 'over') {
      if (--this.overTicks <= 0) this.finish(this.arena.standings().map(({ id, score }) => ({ id, score })));
      return;
    }
    const present = this.players();
    const ids = new Set(present.map((p) => p.id));
    this.arena.absent = new Set([...this.arena.snakes.keys()].filter((id) => !ids.has(id)));
    for (const { id, bot } of present) {
      // Now and then a bot misses a beat, which keeps it beatable.
      if (!bot || this.random() < 0.08) continue;
      const dir = chooseTurn(this.arena, id);
      if (dir) this.arena.turn(id, dir);
    }
    this.broadcast({ k: 'tick', ...this.arena.tick() });
  }

  onInput(playerId, input) {
    this.arena.turn(playerId, input.dir);
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    if (this.arena.phase !== 'over') this.arena.addPlayer(playerId);
    this.sendTo(playerId, this.#sync());
  }

  /** A big screen that only watches: everything in this game is public. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  onPlayerRemoved(playerId) {
    this.arena.removePlayer(playerId);
  }
}
