// The line to the server. The offline preview replaces this file with one that
// runs the rooms inside the page (see scripts/build-preview.js).
export const offline = false;

const RETRY_MS = [500, 1000, 2000, 4000, 5000];

/** Keeps a connection open, and opens it again when it drops. */
export function connect({ onOpen, onMessage, onLost }) {
  let socket;
  let attempts = 0;
  const url = new URL('ws', location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.hash = '';

  const open = () => {
    socket = new WebSocket(url);
    socket.onopen = () => { attempts = 0; onOpen(); };
    socket.onmessage = (event) => onMessage(JSON.parse(event.data));
    socket.onclose = () => {
      onLost();
      setTimeout(open, RETRY_MS[Math.min(attempts++, RETRY_MS.length - 1)]);
    };
  };
  open();
  return { send(message) { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); } };
}
