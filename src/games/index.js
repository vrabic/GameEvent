import { CometRun } from './comet-run/game.js';
import { DeskDerby } from './desk-derby/game.js';

// Every game the portal offers, one line each, in the order shown to the host.
// What a game has to provide is described in docs/adding-a-game.md.
export const games = new Map([
  CometRun,
  DeskDerby,
].map((game) => [game.id, game]));
