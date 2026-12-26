import test from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { once } from 'node:events';
import { startServer } from '../server/index.js';

test('the server stops at once, even with a request that never ends', { timeout: 5000 }, async () => {
  const { port, close } = await startServer({ port: 0 });
  const socket = connect(port, '127.0.0.1');
  socket.on('error', () => {});
  await once(socket, 'connect');
  socket.write('GET / HTTP/1.1\r\nHost: test\r\n'); // the empty line at the end is missing
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const ended = once(socket, 'close');
  await close();
  await ended;
  assert.ok(socket.destroyed);
});
