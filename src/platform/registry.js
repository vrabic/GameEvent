import { Room, RoomError } from './room.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so codes never spell words
const CODE_LENGTH = 4;
const MAX_ROOMS = 200;

export class RoomRegistry {
  constructor(roomOptions = {}) {
    this.rooms = new Map();
    this.roomOptions = roomOptions;
  }

  create() {
    if (this.rooms.size >= MAX_ROOMS) [...this.rooms.values()].find((room) => room.waiting)?.close();
    if (this.rooms.size >= MAX_ROOMS) throw new RoomError('busy', 'Too many rooms are open right now. Try again later.');
    let code;
    do {
      const random = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
      code = Array.from(random, (n) => LETTERS[n % LETTERS.length]).join('');
    } while (this.rooms.has(code));
    const room = new Room(code, { ...this.roomOptions, onEmpty: () => this.rooms.delete(code) });
    this.rooms.set(code, room);
    return room;
  }

  find(code) {
    return this.rooms.get(String(code ?? '').trim().toUpperCase());
  }
}
