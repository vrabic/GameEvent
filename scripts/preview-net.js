// Stands in for public/net.js in the offline preview: the same rooms and games
// as on the server, but inside this page.
import { RoomRegistry } from '../src/platform/registry.js';
import { Session } from '../src/platform/session.js';

export const offline = true;

export function connect({ onOpen, onMessage }) {
  const deliver = (message) => {
    const copy = structuredClone(message);
    setTimeout(() => onMessage(copy));
  };
  const session = new Session(new RoomRegistry(), deliver);
  setTimeout(onOpen);
  return { send: (message) => session.receive(message) };
}
