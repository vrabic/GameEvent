// Fills one room with real connections and measures how evenly the ticks arrive.
//   npm run load-test                       20 players against a local server
//   npm run load-test -- wss://host/ws 12   12 players against another server
import WebSocket from 'ws';
import { startServer } from '../server/index.js';

const [target, count = '20'] = process.argv.slice(2);
const server = target ? null : await startServer({ port: 0 });
const url = target ?? `ws://localhost:${server.port}/ws`;
const SECONDS = 20;

function player(name, enter) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const p = { socket, bytes: 0, gaps: [], last: null, trips: [], joined: null };
    socket.on('error', reject);
    socket.on('open', () => socket.send(JSON.stringify({ ...enter, name })));
    socket.on('message', (data) => {
      p.bytes += data.length;
      const message = JSON.parse(data);
      if (message.t === 'joined') { p.joined = message; resolve(p); }
      if (message.t === 'pong') p.trips.push(performance.now() - message.at);
      if (message.t !== 'game') return;
      if (message.k !== 'tick') { p.last = null; return; }
      const now = performance.now();
      if (p.last !== null) p.gaps.push(now - p.last);
      p.last = now;
    });
  });
}

const host = await player('Load 1', { t: 'create' });
const others = await Promise.all(Array.from({ length: Number(count) - 1 },
  (_, i) => player(`Load ${i + 2}`, { t: 'join', code: host.joined.code })));
const all = [host, ...others];
host.socket.send(JSON.stringify({ t: 'options', options: { rounds: 10 } }));
host.socket.send(JSON.stringify({ t: 'start' }));
for (const p of all) p.bytes = 0;

const steering = setInterval(() => {
  for (const p of all) {
    p.socket.send(JSON.stringify({ t: 'input', dir: Math.floor(Math.random() * 4) }));
    p.socket.send(JSON.stringify({ t: 'ping', at: performance.now() }));
  }
}, 150);
await new Promise((resolve) => setTimeout(resolve, SECONDS * 1000));
clearInterval(steering);

const sorted = (key) => all.flatMap((p) => p[key]).sort((a, b) => a - b);
const at = (values, q) => values[Math.floor(values.length * q)]?.toFixed(1);
const gaps = sorted('gaps');
const trips = sorted('trips');
const total = all.reduce((sum, p) => sum + p.bytes, 0) / SECONDS;
console.log(`${all.length} players, ${SECONDS} s, ${gaps.length} ticks received`);
console.log(`gap between ticks:  median ${at(gaps, 0.5)} ms, 99% ${at(gaps, 0.99)} ms, longest ${at(gaps, 0.9999)} ms`);
console.log(`round trip:         median ${at(trips, 0.5)} ms, 99% ${at(trips, 0.99)} ms`);
console.log(`sent by the server: ${(total / 1000).toFixed(0)} kB/s for everyone, without protocol overhead`);
for (const p of all) p.socket.terminate();
await server?.close();
