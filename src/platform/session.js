import { RoomError } from './room.js';

const MAX_MESSAGES_PER_SECOND = 60;
const MAX_FAILED_JOINS = 15;

/**
 * One connection of a player or of a big screen, whatever carries it (a WebSocket on the server, a
 * plain function call in the offline preview).
 * send(message, text): text is the ready-made JSON when one exists.
 */
export class Session {
  #room = null;
  #player = null;
  #screen = null; // set instead of #player when this connection only watches
  #failedJoins = 0;
  #windowStart = 0;
  #inWindow = 0;

  constructor(registry, send, hangUp = () => {}) {
    this.registry = registry;
    this.send = send;
    this.hangUp = hangUp;
  }

  receive(message) {
    if (this.#flooding()) return this.hangUp();
    if (message === null || typeof message !== 'object') return;
    try {
      this.#handle(message);
    } catch (error) {
      if (!(error instanceof RoomError)) throw error;
      this.send({ t: 'error', code: error.code, message: error.message });
    }
  }

  #flooding() {
    const now = Date.now();
    if (now - this.#windowStart > 1000) { this.#windowStart = now; this.#inWindow = 0; }
    return ++this.#inWindow > MAX_MESSAGES_PER_SECOND;
  }

  #handle(message) {
    if (message.t === 'ping') return this.send({ t: 'pong', at: message.at });
    if (!this.#room) return this.#enter(message);
    if (this.#screen) return message.t === 'leave' && this.#stopWatching();
    const isHost = this.#room.hostId === this.#player.id;
    switch (message.t) {
      case 'input': return this.#room.game?.onInput(this.#player.id, message);
      case 'avatar': return this.#room.setAvatar(this.#player, message.avatar);
      case 'team': return this.#room.setTeam(this.#player, message.contest, message.team);
      case 'react': return this.#room.react(this.#player, message.reaction);
      case 'leave': return this.#leave();
      case 'start': return isHost && this.#room.start();
      case 'stop': return isHost && this.#room.stop();
      case 'pick': return isHost && this.#room.pickGame(message.game);
      case 'bots': return isHost && this.#room.setBots(message.count);
      case 'options': return isHost && this.#room.setOptions(message.options);
      case 'contest': return isHost && this.#room.setContest(message.contest, { on: message.on, teams: message.teams });
      case 'finale': return isHost && this.#room.setFinale(message.on);
      case 'reset-ranking': return isHost && this.#room.resetRanking();
    }
  }

  #enter(message) {
    if (message.t === 'screen') return this.#watch(this.#find(message.code));
    if (message.t !== 'create' && message.t !== 'join') return;
    const name = cleanName(message.name);
    if (!name) throw new RoomError('name', 'Enter a nickname first.');
    if (message.t === 'create') {
      this.#seat(this.registry.create(), name, message);
      return;
    }
    this.#seat(this.#find(message.code), name, message);
  }

  #find(code) {
    const room = this.registry.find(code);
    if (room) return room;
    if (++this.#failedJoins >= MAX_FAILED_JOINS) this.hangUp();
    throw new RoomError('no-room', 'There is no room with this code. Check it with your host.');
  }

  #watch(room) {
    this.#screen = room.joinScreen(this.send, () => {
      this.#room = this.#screen = null;
      this.send({ t: 'left' });
    });
    this.#room = room;
  }

  #stopWatching() {
    this.#room.removeScreen(this.#screen.id);
    this.#room = this.#screen = null;
    this.send({ t: 'left' });
  }

  #seat(room, name, { token, avatar }) {
    this.#player = (token && room.rejoin(token, this.send, name, avatar)) || room.join(name, this.send, { avatar, token });
    this.#room = room;
    // If the same player opens the room again elsewhere, this connection ends.
    this.#player.replaced = () => {
      this.#room = this.#player = null;
      this.send({ t: 'replaced' });
    };
  }

  #leave() {
    const room = this.#room;
    const { id } = this.#player;
    this.#room = this.#player = null;
    room.remove(id);
    this.send({ t: 'left' });
  }

  closed() {
    if (this.#screen) this.#room.removeScreen(this.#screen.id);
    else if (this.#room) this.#room.disconnected(this.#player);
    this.#room = this.#player = this.#screen = null;
  }
}

export function cleanName(name) {
  if (typeof name !== 'string') return '';
  return [...name.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, 16).join('').trim();
}
