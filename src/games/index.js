import { CometRun } from './comet-run/game.js';
import { SnakeArenaGame } from './snake-arena/game.js';
import { RubbleRumble } from './rubble-rumble/game.js';

// Every game the portal offers, one line each, in the order shown to the host.
// What a game has to provide is described in docs/adding-a-game.md.
export const games = new Map([
  CometRun,
  SnakeArenaGame,
  RubbleRumble,
].map((game) => [game.id, game]));
