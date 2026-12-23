import { games } from '../games/index.js';
import { AVATARS } from '../../public/party/avatars.js';
import { REACTIONS } from '../../public/party/reactions.js';
import { Contests } from './contests.js';
import { Evening, pointsFor, withPlaces } from './evening.js';

export const MAX_PLAYERS = 24;
const REMOVE_AFTER_MS = 45_000; // time to come back after losing the connection
const KEEP_RANKING_MS = 3 * 60 * 60_000; // an empty room with results waits this long, for example over dinner
const MAX_SCREENS = 10;
const REACTION_GAP_MS = 250;
const BOT_NAMES = ['Halley', 'Encke', 'Biela', 'Lexell', 'Tuttle', 'Borrelly', 'Wolf', 'Faye', 'Olbers', 'Holmes',
  'Kopff', 'Tempel', 'Crommelin', 'Schaumasse', 'Neujmin', 'Finlay', 'Brooks', 'Comas', 'Whipple', 'Arend',
  'Daniel', 'Gale', 'Ashbrook', 'Klemola'];

/** A group of players behind one code. Knows nothing about any game's rules. */
export class Room {
  #nextId = 1;
  #nextScreen = 1;
  #timer = null;
  #emptyTimer = null;
  #departed = new Map(); // token => id, for people in the ranking who left

  constructor(code, { onEmpty = () => {}, removeAfterMs = REMOVE_AFTER_MS, keepRankingMs = KEEP_RANKING_MS } = {}) {
    this.code = code;
    this.onEmpty = onEmpty;
    this.removeAfterMs = removeAfterMs;
    this.keepRankingMs = keepRankingMs;
    this.players = new Map(); // in order of joining
    this.screens = new Map(); // watching connections without a player, such as a projector
    this.evening = new Evening();
    this.contests = new Contests();
    this.finale = false; // everybody sees the winner of the evening
    this.gameId = games.keys().next().value;
    this.options = games.get(this.gameId).defaults;
    this.game = null;
    this.lastResult = null;
  }

  // The host is whoever has been here longest and is connected, so a host
  // who reloads the page gets the role back.
  get hostId() {
    for (const p of this.players.values()) if (p.send) return p.id;
    return null;
  }

  // ---- joining and leaving

  /** token: from an earlier seat, brings back that person's place in the ranking. */
  join(name, send, { avatar, token } = {}) {
    if (this.players.size >= MAX_PLAYERS && !this.#dropOneBot()) throw new RoomError('full', 'This room is full.');
    const formerId = this.#departed.get(token);
    const player = this.#add(this.#uniqueName(name), {
      send,
      token: formerId ? token : crypto.randomUUID(),
      ...(isAvatar(avatar) && { avatar }),
    });
    if (formerId) {
      this.#departed.delete(token);
      this.evening.move(formerId, player.id);
      this.contests.move(formerId, player.id);
    }
    this.#welcome(player);
    return player;
  }

  /** Take a seat back with the token from an earlier join. */
  rejoin(token, send, name, avatar) {
    const player = [...this.players.values()].find((p) => p.token && p.token === token);
    if (!player) return null;
    clearTimeout(player.removal);
    player.replaced?.();
    player.send = send;
    if (name && name !== player.name) player.name = this.#uniqueName(name, player);
    if (isAvatar(avatar)) player.avatar = avatar;
    this.#welcome(player);
    return player;
  }

  #add(name, fields) {
    const used = new Set([...this.players.values()].map((p) => p.color));
    let color = 0;
    while (used.has(color)) color++;
    const id = this.#nextId++;
    const player = { id, name, color, avatar: this.#freeAvatar(), bot: false, send: null, token: null, ...fields };
    this.players.set(player.id, player);
    return player;
  }

  #freeAvatar() {
    const used = new Set([...this.players.values()].map((p) => p.avatar));
    const free = AVATARS.map((_, i) => i).filter((i) => !used.has(i));
    const from = free.length ? free : AVATARS.map((_, i) => i);
    return from[Math.floor(Math.random() * from.length)];
  }

  #welcome(player) {
    clearTimeout(this.#emptyTimer);
    player.send({ t: 'joined', you: player.id, token: player.token, code: this.code });
    this.#sendTeams(player);
    this.#sendRoom();
    this.game?.onPlayerConnected(player.id);
  }

  #uniqueName(name, self) {
    const taken = new Set([...this.players.values()].filter((p) => p !== self).map((p) => p.name.toLowerCase()));
    let candidate = name;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name} ${n}`;
    return candidate;
  }

  disconnected(player) {
    player.send = null;
    player.replaced = null;
    player.removal = setTimeout(() => this.remove(player.id), this.removeAfterMs);
    player.removal.unref?.();
    this.#sendRoom();
  }

  remove(id) {
    const player = this.players.get(id);
    if (!player) return;
    clearTimeout(player.removal);
    this.players.delete(id);
    this.game?.onPlayerRemoved(id);
    if (player.token && this.evening.has(id)) this.#departed.set(player.token, id);
    else this.contests.forget(id);
    if (![...this.players.values()].every((p) => p.bot)) this.#sendRoom();
    else if (this.evening.matches) this.#wait();
    else this.close();
  }

  /** True while nobody is here and only the ranking is kept. */
  get waiting() {
    return this.players.size === 0;
  }

  #wait() {
    this.#stopGame();
    this.players.clear(); // only bots are left
    this.#emptyTimer = setTimeout(() => this.close(), this.keepRankingMs);
    this.#emptyTimer.unref?.();
    this.#sendRoom();
  }

  close() {
    this.#stopGame();
    for (const p of this.players.values()) clearTimeout(p.removal);
    clearTimeout(this.#emptyTimer);
    this.players.clear();
    for (const screen of this.screens.values()) screen.closed();
    this.screens.clear();
    this.onEmpty(this);
  }

  // ---- screens that only watch

  /** closed is called when the room ends before the screen leaves. */
  joinScreen(send, closed = () => {}) {
    if (this.screens.size >= MAX_SCREENS) throw new RoomError('full', 'Too many big screens are open in this room.');
    const screen = { id: `screen-${this.#nextScreen++}`, send, closed };
    this.screens.set(screen.id, screen);
    send({ t: 'watching', code: this.code });
    this.#sendRoom();
    this.game?.onScreenConnected?.(screen.id);
    return screen;
  }

  removeScreen(id) {
    this.screens.delete(id);
  }

  // ---- what everybody can do

  setAvatar(player, avatar) {
    if (!isAvatar(avatar) || avatar === player.avatar) return;
    player.avatar = avatar;
    this.#sendRoom();
  }

  setTeam(player, contest, team) {
    if (!this.contests.choose(player.id, contest, team)) return;
    this.#sendTeams(player);
    this.#sendRoom();
  }

  // Goes to this person only: some choices are nobody else's business.
  #sendTeams(player) {
    player.send?.({ t: 'teams', teams: this.contests.choicesOf(player.id) });
  }

  react(player, reaction) {
    const now = Date.now();
    if (!Number.isInteger(reaction) || !(reaction in REACTIONS) || now - (player.reactedAt ?? 0) < REACTION_GAP_MS) return;
    player.reactedAt = now;
    this.#broadcast({ t: 'react', from: player.id, reaction });
  }

  // ---- what the host can do

  setBots(count) {
    if (this.game) return;
    const bots = [...this.players.values()].filter((p) => p.bot);
    const humans = this.players.size - bots.length;
    const wanted = Math.max(0, Math.min(MAX_PLAYERS - humans, Math.floor(count) || 0));
    while (bots.length > wanted) this.players.delete(bots.pop().id);
    for (let n = bots.length; n < wanted; n++) {
      const names = new Set([...this.players.values()].map((p) => p.name));
      const name = BOT_NAMES.find((b) => !names.has(b)) ?? 'Comet';
      this.#add(this.#uniqueName(name), { bot: true });
    }
    this.#sendRoom();
  }

  #dropOneBot() {
    const bot = !this.game && [...this.players.values()].findLast((p) => p.bot);
    return Boolean(bot) && this.players.delete(bot.id);
  }

  pickGame(id) {
    if (this.game || !games.has(id) || id === this.gameId) return;
    this.gameId = id;
    this.options = games.get(id).defaults;
    this.lastResult = null;
    this.#sendRoom();
  }

  setOptions(options) {
    if (this.game) return;
    this.options = games.get(this.gameId).cleanOptions(options);
    this.#sendRoom();
  }

  setContest(id, settings) {
    if (this.game || !this.contests.set(id, settings)) return;
    for (const player of this.players.values()) this.#sendTeams(player);
    this.#sendRoom();
  }

  /** Show or hide the winner of the evening, across all matches. */
  setFinale(on) {
    if (this.game || !this.evening.matches || this.finale === (on === true)) return;
    this.finale = on === true;
    this.#sendRoom();
  }

  resetRanking() {
    if (this.game) return;
    this.evening = new Evening();
    this.finale = false;
    this.#departed.clear();
    this.lastResult = null;
    this.#sendRoom();
  }

  start() {
    const Game = games.get(this.gameId);
    if (this.game) return;
    if (this.#present().length < Game.minPlayers) {
      throw new RoomError('too-few', `${Game.title} needs at least ${Game.minPlayers} players.${Game.bots ? ' Add a bot to try it alone.' : ''}`);
    }
    this.lastResult = null;
    this.finale = false;
    this.game = new Game({
      players: () => this.#present(),
      isHost: (id) => id === this.hostId,
      contests: () => this.contests.list.filter((c) => c.on && c.shown).map(({ id, teams }) => ({ id, teams: [...teams] })),
      options: this.options,
      broadcast: (message) => this.#broadcast({ t: 'game', ...message }),
      sendTo: (id, message) => (this.players.get(id) ?? this.screens.get(id))?.send?.({ t: 'game', ...message }),
      finish: (standings) => this.#finish(standings),
    });
    this.#sendRoom();
    for (const id of this.screens.keys()) this.game.onScreenConnected?.(id);
    this.#run(this.game);
  }

  /** The host breaks the match off; there is no ranking. */
  stop() {
    if (!this.game) return;
    this.#stopGame();
    this.#sendRoom();
  }

  // People who are connected right now, and bots if the game can steer them.
  #present() {
    const { bots } = games.get(this.gameId);
    return [...this.players.values()]
      .filter((p) => (p.bot ? bots : p.send))
      .map(({ id, name, color, bot }) => ({ id, name, color, bot, teams: this.contests.shownFor(id) }));
  }

  // Steps the game at a steady average rate even if single timers fire late.
  #run(game) {
    let next = performance.now() + game.stepMs;
    const loop = () => {
      const now = performance.now();
      if (now - next > 1000) next = now; // the machine slept: do not race to catch up
      while (this.game === game && next <= now) { game.step(); next += game.stepMs; }
      if (this.game === game) this.#timer = setTimeout(loop, Math.max(0, next - performance.now()));
    };
    this.#timer = setTimeout(loop, game.stepMs);
  }

  #finish(standings) {
    this.#stopGame();
    const known = standings.filter(({ id }) => this.players.has(id));
    this.lastResult = withPlaces(known).map(({ id, score, place }) => {
      const { name, color, avatar, bot } = this.players.get(id);
      return { id, name, color, avatar, bot, score, place, points: pointsFor(place, known.length) };
    });
    this.evening.add(this.lastResult);
    this.#sendRoom();
  }

  #stopGame() {
    clearTimeout(this.#timer);
    this.game = null;
  }

  // ---- messages

  #sendRoom() {
    this.#broadcast({
      t: 'room',
      code: this.code,
      host: this.hostId,
      playing: this.game !== null,
      game: this.gameId,
      games: [...games.values()].map(({ id, title, minPlayers, bots, prototype }) => ({
        id, title, minPlayers, bots, screen: typeof prototype.onScreenConnected === 'function',
      })),
      options: this.options,
      result: this.lastResult,
      evening: { matches: this.evening.matches, ranking: this.#ranking() },
      contests: this.contests.summary(this.evening.ranking()),
      finale: this.finale,
      max: MAX_PLAYERS,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, color: p.color, avatar: p.avatar, bot: p.bot, teams: this.contests.shownFor(p.id), online: p.bot || p.send !== null,
      })),
    });
  }

  // Names and avatars as they are now, or as they were for people who left.
  #ranking() {
    return this.evening.ranking().map((entry) => {
      const p = this.players.get(entry.id);
      return p
        ? { ...entry, name: p.name, color: p.color, avatar: p.avatar, online: p.send !== null }
        : { ...entry, online: false };
    });
  }

  #broadcast(message) {
    const text = JSON.stringify(message);
    for (const p of this.players.values()) p.send?.(message, text);
    for (const screen of this.screens.values()) screen.send(message, text);
  }
}

const isAvatar = (value) => Number.isInteger(value) && value in AVATARS;

export class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
