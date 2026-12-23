import { CometRun } from './comet-run/game.js';
import { ShortFuse } from './short-fuse/game.js';
import { DeskDerby } from './desk-derby/game.js';
import { RubbleRumble } from './rubble-rumble/game.js';

// Every game the portal offers, one line each, in the order shown to the host.
// What a game has to provide is described in docs/adding-a-game.md.
export const games = new Map([
  CometRun,
  ShortFuse,
  DeskDerby,
  RubbleRumble,
].map((game) => [game.id, game]));
