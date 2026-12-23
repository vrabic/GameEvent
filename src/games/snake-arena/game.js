import { SnakeArena, TICKS_PER_SECOND } from './arena.js';
import { chooseTurn } from './bots.js';

const OVER_TICKS = 6 * TICKS_PER_SECOND; // how long the final standings stay up
const BREAK_TICKS = 4 * TICKS_PER_SECOND; // between two knockout rounds
const MINUTES = [2, 3, 5];
const OUT = 'You are out';
const BACK = 'You come back';
const RANDOM = 'Random';
const CRASH = [RANDOM, OUT, BACK]; // shown to the host as they are

/**
 * One match of Snake Arena. The host chooses what a crash means:
 * - out: the last snake wins the round. New rounds start until the time is up,
 *   and the round that is running then is played to its end.
 * - back: one long round in which crashed snakes return.
 * - random: the game picks one of the two for the whole match.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class SnakeArenaGame {
  static id = 'snake-arena';
  static title = 'Snake Arena';
  static minPlayers = 2;
  static bots = true;
  static defaults = { crash: RANDOM, minutes: 3 };

  static cleanOptions(options) {
    const { crash, minutes } = SnakeArenaGame.defaults;
    return {
      crash: CRASH.includes(options?.crash) ? options.crash : crash,
      minutes: MINUTES.includes(options?.minutes) ? options.minutes : minutes,
    };
  }

  stepMs = 1000 / TICKS_PER_SECOND;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.knockout = options.crash === RANDOM ? random() < 0.5 : options.crash === OUT;
    this.round = 0;
    this.#startRound(options.minutes * 60, []);
  }

  // earlier: the standings so far. They include people without a connection.
  #startRound(roundSeconds, earlier) {
    const present = this.players();
    const ids = new Set(present.map((p) => p.id));
    const known = new Set(earlier.map((s) => s.id));
    this.round += 1;
    this.arena = new SnakeArena({
      players: [...earlier, ...present.filter((p) => !known.has(p.id)).map(({ id }) => ({ id }))],
      absent: earlier.map((s) => s.id).filter((id) => !ids.has(id)),
      roundSeconds,
      knockout: this.knockout,
      random: this.random,
    });
    this.overTicks = null;
    this.broadcast(this.#sync());
  }

  #sync() {
    return { k: 'sync', round: this.round, ...this.arena.state() };
  }

  #afterRound() {
    const left = this.arena.phaseTicks;
    this.overTicks ??= left > 0 ? BREAK_TICKS : OVER_TICKS;
    if (--this.overTicks > 0) return;
    const standings = this.arena.standings();
    if (left > 0) this.#startRound(left / TICKS_PER_SECOND, standings);
    else this.finish(standings.map(({ id, score }) => ({ id, score })));
  }

  step() {
    if (this.arena.phase === 'over') {
      this.#afterRound();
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
