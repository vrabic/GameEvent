import { TICK_RATE } from '../../../public/games/rubble-rumble/physics.js';
import { Arena } from './arena.js';
import { botInput } from './bots.js';

const MINUTES = [2, 3, 5];
const FINAL_TICKS = 5 * TICK_RATE; // the last ranking stays up for a moment
const TICKS_PER_MESSAGE = 2;

/**
 * One match of Rubble Rumble: a single timed round, everybody against everybody.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class RubbleRumble {
  static id = 'rubble-rumble';
  static title = 'Rubble Rumble';
  static minPlayers = 2;
  static bots = true;
  static defaults = { minutes: 3 };

  static cleanOptions(options) {
    return { minutes: MINUTES.includes(options?.minutes) ? options.minutes : RubbleRumble.defaults.minutes };
  }

  stepMs = 1000 / TICK_RATE;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players; // () => current players of the room
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.arena = new Arena({ seconds: options.minutes * 60, random });
    this.finalTicks = FINAL_TICKS;
    this.#seatPlayers();
    this.broadcast(this.arena.update());
  }

  step() {
    const { arena } = this;
    if (arena.finished && --this.finalTicks <= 0) {
      this.#seatPlayers();
      this.finish(arena.results());
      return;
    }
    if (arena.tickNo % TICK_RATE === 0) this.#seatPlayers();
    for (const id of this.bots) {
      // Skill differs from bot to bot, so there is always someone to beat.
      arena.input(id, botInput(arena, id, 0.15 + ((id * 7) % 10) / 14));
    }
    arena.tick();
    if (arena.tickNo % TICKS_PER_MESSAGE === 0) this.broadcast(arena.update());
  }

  // Ships of people who lost their connection leave the arena, so nobody can
  // collect easy points. Their score waits for them.
  #seatPlayers() {
    const present = this.players();
    const ids = new Set(present.map((p) => p.id));
    for (const id of [...this.arena.players.keys()]) if (!ids.has(id)) this.arena.removePlayer(id);
    for (const id of ids) this.arena.addPlayer(id);
    this.bots = present.filter((p) => p.bot).map((p) => p.id);
  }

  onInput(playerId, input) {
    this.arena.input(playerId, input);
  }

  onPlayerConnected(playerId) {
    this.arena.addPlayer(playerId);
    this.sendTo(playerId, this.arena.snapshot());
  }

  /** A projector or other big screen joined: it shows the whole arena. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.arena.snapshot());
  }

  onPlayerRemoved(playerId) {
    this.arena.removePlayer(playerId);
  }
}
