import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { RoomRegistry } from '../src/platform/registry.js';
import { Session } from '../src/platform/session.js';
import { openQuestions } from './questions.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};
const HEARTBEAT_MS = 20_000; // also keeps reverse proxies from closing quiet connections

export async function startServer({ port = 3000, host, questions } = {}) {
  const registry = new RoomRegistry();
  const quiz = await openQuestions(questions);

  const http = createServer(async (request, response) => {
    if (request.url.startsWith('/api/questions')) return quiz.handle(request, response);
    if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405).end();
    let path;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      return response.writeHead(400).end();
    }
    if (path === '/healthz') return response.writeHead(200).end('ok');
    const file = normalize(join(PUBLIC, path === '/' ? 'index.html' : path));
    const type = TYPES[extname(file)];
    if (!file.startsWith(PUBLIC + sep) || !type) return response.writeHead(404).end('Not found');
    try {
      const body = await readFile(file);
      response.writeHead(200, {
        'content-type': type,
        'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff',
      }).end(request.method === 'HEAD' ? undefined : body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });

  const sockets = new WebSocketServer({ server: http, path: '/ws', maxPayload: 2048 });
  sockets.on('connection', (socket) => {
    const session = new Session(
      registry,
      (message, text) => { if (socket.readyState === socket.OPEN) socket.send(text ?? JSON.stringify(message)); },
      () => socket.close(1008),
    );
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('message', (data) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      session.receive(message);
    });
    socket.on('close', () => session.closed());
    socket.on('error', () => socket.terminate());
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.isAlive) { socket.terminate(); continue; }
      socket.isAlive = false;
      socket.ping();
    }
  }, HEARTBEAT_MS);

  const close = async () => {
    clearInterval(heartbeat);
    for (const socket of sockets.clients) socket.terminate();
    for (const room of [...registry.rooms.values()]) room.close();
    await new Promise((resolve) => {
      http.close(resolve);
      http.closeAllConnections(); // otherwise a stuck request keeps the server alive until it is killed
    });
    await quiz.close();
  };

  return new Promise((resolve) => {
    http.listen(port, host, () => resolve({ port: http.address().port, registry, quizKey: quiz.key, close }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { port, quizKey, close } = await startServer({
    port: Number(process.env.PORT ?? 3000),
    questions: { dir: process.env.DATA_DIR ?? 'data', key: process.env.QUIZ_KEY, trivia: process.env.TRIVIA !== 'off' },
  });
  const address = (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  console.log(`Game portal is running on ${address}`);
  console.log(`Quiz questions can be handed in at ${address}/questions.html#${quizKey}`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => close().then(() => process.exit(0)));
}
