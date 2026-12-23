import { RoomError } from './room.js';

const MAX_MESSAGES_PER_SECOND = 60;
const MAX_FAILED_JOINS = 15;

/**
 * One player's connection, whatever carries it (a WebSocket on the server, a
 * plain function call in the offline preview).
 * send(message, text): text is the ready-made JSON when one exists.
 */
export class Session {
  #room = null;
  #player = null;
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
    const isHost = this.#room.hostId === this.#player.id;
    switch (message.t) {
      case 'input': return this.#room.game?.onInput(this.#player.id, message);
      case 'leave': return this.#leave();
      case 'start': return isHost && this.#room.start();
      case 'stop': return isHost && this.#room.stop();
      case 'pick': return isHost && this.#room.pickGame(message.game);
      case 'bots': return isHost && this.#room.setBots(message.count);
      case 'options': return isHost && this.#room.setOptions(message.options);
    }
  }

  #enter(message) {
    if (message.t !== 'create' && message.t !== 'join') return;
    const name = cleanName(message.name);
    if (!name) throw new RoomError('name', 'Enter a nickname first.');
    if (message.t === 'create') {
      this.#seat(this.registry.create(), name);
      return;
    }
    const room = this.registry.find(message.code);
    if (!room) {
      if (++this.#failedJoins >= MAX_FAILED_JOINS) return this.hangUp();
      throw new RoomError('no-room', 'There is no room with this code. Check it with your host.');
    }
    this.#seat(room, name, message.token);
  }

  #seat(room, name, token) {
    this.#player = (token && room.rejoin(token, this.send, name)) || room.join(name, this.send);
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
    if (this.#room) this.#room.disconnected(this.#player);
    this.#room = this.#player = null;
  }
}

export function cleanName(name) {
  if (typeof name !== 'string') return '';
  return [...name.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, 16).join('').trim();
}
