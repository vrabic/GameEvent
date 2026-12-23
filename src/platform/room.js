import { games } from '../games/index.js';

export const MAX_PLAYERS = 24;
const REMOVE_AFTER_MS = 45_000; // time to come back after losing the connection
const BOT_NAMES = ['Halley', 'Encke', 'Biela', 'Lexell', 'Tuttle', 'Borrelly', 'Wolf', 'Faye', 'Olbers', 'Holmes',
  'Kopff', 'Tempel', 'Crommelin', 'Schaumasse', 'Neujmin', 'Finlay', 'Brooks', 'Comas', 'Whipple', 'Arend',
  'Daniel', 'Gale', 'Ashbrook', 'Klemola'];

/** A group of players behind one code. Knows nothing about any game's rules. */
export class Room {
  #nextId = 1;
  #timer = null;

  constructor(code, { onEmpty = () => {}, removeAfterMs = REMOVE_AFTER_MS } = {}) {
    this.code = code;
    this.onEmpty = onEmpty;
    this.removeAfterMs = removeAfterMs;
    this.players = new Map(); // in order of joining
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

  join(name, send) {
    if (this.players.size >= MAX_PLAYERS && !this.#dropOneBot()) throw new RoomError('full', 'This room is full.');
    const player = this.#add(this.#uniqueName(name), { send, token: crypto.randomUUID() });
    this.#welcome(player);
    return player;
  }

  /** Take a seat back with the token from an earlier join. */
  rejoin(token, send, name) {
    const player = [...this.players.values()].find((p) => p.token && p.token === token);
    if (!player) return null;
    clearTimeout(player.removal);
    player.replaced?.();
    player.send = send;
    if (name && name !== player.name) player.name = this.#uniqueName(name, player);
    this.#welcome(player);
    return player;
  }

  #add(name, fields) {
    const used = new Set([...this.players.values()].map((p) => p.color));
    let color = 0;
    while (used.has(color)) color++;
    const player = { id: this.#nextId++, name, color, bot: false, send: null, token: null, ...fields };
    this.players.set(player.id, player);
    return player;
  }

  #welcome(player) {
    player.send({ t: 'joined', you: player.id, token: player.token, code: this.code });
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
    if ([...this.players.values()].every((p) => p.bot)) this.close();
    else this.#sendRoom();
  }

  close() {
    this.#stopGame();
    for (const p of this.players.values()) clearTimeout(p.removal);
    this.players.clear();
    this.onEmpty(this);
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

  start() {
    const Game = games.get(this.gameId);
    if (this.game) return;
    if (this.#present().length < Game.minPlayers) {
      throw new RoomError('too-few', `${Game.title} needs at least ${Game.minPlayers} players.${Game.bots ? ' Add a bot to try it alone.' : ''}`);
    }
    this.lastResult = null;
    this.game = new Game({
      players: () => this.#present(),
      options: this.options,
      broadcast: (message) => this.#broadcast({ t: 'game', ...message }),
      sendTo: (id, message) => this.players.get(id)?.send?.({ t: 'game', ...message }),
      finish: (standings) => this.#finish(standings),
    });
    this.#sendRoom();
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
      .map(({ id, name, color, bot }) => ({ id, name, color, bot }));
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
    this.lastResult = standings.filter(({ id }) => this.players.has(id)).map(({ id, score }) => {
      const { name, color } = this.players.get(id);
      return { id, name, color, score };
    });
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
      games: [...games.values()].map(({ id, title, minPlayers, bots }) => ({ id, title, minPlayers, bots })),
      options: this.options,
      result: this.lastResult,
      max: MAX_PLAYERS,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, color: p.color, bot: p.bot, online: p.bot || p.send !== null,
      })),
    });
  }

  #broadcast(message) {
    const text = JSON.stringify(message);
    for (const p of this.players.values()) p.send?.(message, text);
  }
}

export class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
