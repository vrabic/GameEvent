import { CometRun } from './comet-run/game.js';

/**
 * Every game the portal offers. A game is a class with
 *   static id, title, minPlayers, defaults, cleanOptions(options)
 *   constructor({ players, options, broadcast, sendTo, finish })
 *   stepMs, step()                 called by the room at that interval
 *   onInput(playerId, input)       a message from a player's game screen
 *   onPlayerConnected(playerId)    joined late or came back: send the state
 *   onPlayerRemoved(playerId)
 * and calls finish(standings) with [{ id, score }], best first, when done.
 * The browser half is a view, registered in public/games/index.js.
 * players() lists who is present right now as { id, bot }; bots are optional
 * seats without a person, which the game steers itself.
 * Messages passed to broadcast and sendTo reach the view as they are, with
 * t: 'game' added, so use another key (such as k) for your own message type.
 * Input arrives as { t: 'input', ...whatever the view sent }: check it.
 * Rooms, joining and reconnecting are not its concern (see src/platform).
 */
export const games = new Map([CometRun].map((game) => [game.id, game]));
