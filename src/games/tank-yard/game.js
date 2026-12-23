import { FLAG, TICK_RATE, seconds } from '../../../public/games/tank-yard/shared.js';
import { TankBot } from './bots.js';
import { TankMatch } from './match.js';

const TICKS_PER_FRAME = 2; // the browser smooths the movement in between
const RESULT_TICKS = seconds(5);
const PRESENCE_TICKS = seconds(1);

// Positions travel as hundredths of a tile and angles as degrees, which keeps
// a frame for 24 tanks below 1 KB.
const hundredths = (value) => Math.round(value * 100);
const degrees = (angle) => Math.round((angle * 180) / Math.PI);

/**
 * Tank Yard: top-down tank battle on a timer, most knockouts win.
 * Connects a TankMatch to a room, see docs/adding-a-game.md.
 */
export class TankYard {
  static id = 'tank-yard';
  static title = 'Tank Yard';
  static minPlayers = 2;
  static bots = true;
  static defaults = { mode: 'Solo', minutes: 3 };

  static cleanOptions(options) {
    const { mode, minutes } = TankYard.defaults;
    return {
      mode: ['Solo', 'Teams'].includes(options?.mode) ? options.mode : mode,
      minutes: [2, 3, 5].includes(options?.minutes) ? options.minutes : minutes,
    };
  }

  stepMs = 1000 / TICK_RATE;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    const starters = players();
    this.match = new TankMatch({
      mode: options.mode,
      duration: options.minutes * 60,
      players: starters.length,
      random,
    });
    this.bots = [];
    for (const { id, bot } of starters) {
      this.match.addPlayer(id);
      if (bot) this.bots.push(new TankBot(this.match, id, { skill: 0.3 + random() * 0.45, random }));
    }
    this.resultTicks = RESULT_TICKS;
    this.broadcast(this.#sync());
  }

  step() {
    const { match } = this;
    if (match.over) {
      if (--this.resultTicks === 0) this.finish(this.#standings());
      return;
    }
    if (match.tickCount % PRESENCE_TICKS === 0) this.#parkMissingPlayers();
    const { phase } = match;
    for (const bot of this.bots) bot.update();
    match.tick();
    if (match.tickCount % TICKS_PER_FRAME === 0 || match.phase !== phase) this.broadcast(this.#frame());
    if (match.phase !== phase) this.broadcast(this.#phase());
  }

  /** Somebody who lost the connection must not stand around as an easy target. */
  #parkMissingPlayers() {
    const present = new Set(this.players().map((p) => p.id));
    for (const id of this.match.players.keys()) if (!present.has(id)) this.match.parkPlayer(id);
  }

  #phase() {
    const { phase, tickCount, phaseLeft, winners } = this.match;
    return { k: 'phase', phase, ends: tickCount + phaseLeft, winners };
  }

  /** The complete state, for the start and for everyone who joins later. */
  #sync() {
    const { match } = this;
    const { cols, rows, seed } = match.arena;
    return {
      ...this.#phase(),
      k: 'sync',
      n: match.tickCount,
      mode: match.mode,
      arena: { cols, rows, seed },
      bricks: [...match.brickHp.values()].join(''),
      tanks: [...match.players.values()].map(({ id, team, kills, deaths }) => ({ id, team, kills, deaths })),
      rows: this.#tankRows(),
      shells: match.shells.map(shellRow),
      pickups: match.pickups.map(pickupRow),
      teams: match.teamScore,
    };
  }

  /** What changes all the time, plus whatever happened since the last frame. */
  #frame() {
    const { match } = this;
    const { shells, gone, bricks, pickups, kills } = match.takeEvents();
    const frame = { k: 'frame', n: match.tickCount, rows: this.#tankRows() };
    const flying = [...shells].filter((shell) => shell.life > 0);
    if (flying.length) frame.shells = flying.map(shellRow);
    if (gone.length) frame.gone = gone.map((s) => [s.id, hundredths(s.x), hundredths(s.y)]);
    if (bricks.size) frame.bricks = [...bricks].map((index) => [index, match.brickHp.get(index)]);
    if (pickups) frame.pickups = match.pickups.map(pickupRow);
    if (kills.length) {
      frame.kills = kills.map(({ killer, victim }) => [killer.id, victim.id, killer.kills, victim.deaths]);
      frame.teams = match.teamScore;
    }
    return frame;
  }

  #tankRows() {
    return [...this.match.players.values()].filter((p) => !p.away).map((p) => [
      p.id, hundredths(p.x), hundredths(p.y), degrees(p.hull), degrees(p.turret), p.hp,
      (p.shield > 0 ? FLAG.SPAWN_SHIELD : 0) | (p.armor > 0 ? FLAG.ARMOR : 0)
        | (p.rapid > 0 ? FLAG.RAPID : 0) | (p.triple > 0 ? FLAG.TRIPLE : 0)
        | (p.respawnIn > 0 ? FLAG.GONE : 0),
      p.ack,
    ]);
  }

  #standings() {
    const { mode, players, teamScore } = this.match;
    return [...players.values()]
      .map(({ id, team, kills }) => ({ id, score: mode === 'Teams' ? teamScore[team] : kills, kills }))
      .sort((a, b) => b.score - a.score || b.kills - a.kills)
      .map(({ id, score }) => ({ id, score }));
  }

  onInput(playerId, input) {
    this.match.input(playerId, input);
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    const isNew = !this.match.players.has(playerId);
    const { team } = this.match.addPlayer(playerId);
    this.sendTo(playerId, this.#sync());
    if (isNew) this.broadcast({ k: 'join', id: playerId, team });
  }

  /** A big screen that only watches. Nothing in this game is secret. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  onPlayerRemoved(playerId) {
    this.match.removePlayer(playerId);
  }
}

const shellRow = (s) => [
  s.id, s.owner.id, hundredths(s.x), hundredths(s.y), degrees(Math.atan2(s.dy, s.dx)),
];
const pickupRow = (p) => [p.id, p.kind, hundredths(p.x), hundredths(p.y)];
