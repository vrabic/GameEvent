import { CometRun } from './comet-run/game.js';
import { SnakeArenaGame } from './snake-arena/game.js';
import { TeamQuiz } from './team-quiz/game.js';
import { PetriParty } from './petri-party/game.js';
import { ShortFuse } from './short-fuse/game.js';
import { TankYard } from './tank-yard/game.js';
import { RallySquare } from './rally-square/game.js';
import { DeskDerby } from './desk-derby/game.js';
import { RubbleRumble } from './rubble-rumble/game.js';
import { InkHunch } from './ink-hunch/game.js';
import { HonestHoax } from './honest-hoax/game.js';
import { WonkyGreens } from './wonky-greens/game.js';
import { TugTempo } from './tug-tempo/game.js';
import { TopHeavy } from './top-heavy/game.js';
import { FlusterFive } from './fluster-five/game.js';
import { HullTruth } from './hull-truth/game.js';
import { InitialPanic } from './initial-panic/game.js';
import { HintHeist } from './hint-heist/game.js';
import { GirderGallop } from './girder-gallop/game.js';
import { AtlasAstray } from './atlas-astray/game.js';
import { CrowdCover } from './crowd-cover/game.js';
import { GiveOrTake } from './give-or-take/game.js';

// Every game the portal offers, one line each, in the order shown to the host.
// What a game has to provide is described in docs/adding-a-game.md.
export const games = new Map([
  CometRun,
  SnakeArenaGame,
  TeamQuiz,
  PetriParty,
  ShortFuse,
  TankYard,
  RallySquare,
  DeskDerby,
  RubbleRumble,
  InkHunch,
  HonestHoax,
  WonkyGreens,
  TugTempo,
  TopHeavy,
  FlusterFive,
  HullTruth,
  InitialPanic,
  HintHeist,
  GirderGallop,
  AtlasAstray,
  CrowdCover,
  GiveOrTake,
].map((game) => [game.id, game]));
