import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomRegistry } from '../src/platform/registry.js';
import { Session, cleanName } from '../src/platform/session.js';
import { CometRun } from '../src/games/comet-run/game.js';

function client(registry) {
  const inbox = [];
  const c = { inbox, hungUp: false };
  c.session = new Session(registry, (m) => inbox.push(structuredClone(m)), () => { c.hungUp = true; });
  c.say = (m) => c.session.receive(m);
  c.last = (t) => inbox.findLast((m) => m.t === t);
  return c;
}

function roomWith(t, ...names) {
  const registry = new RoomRegistry();
  t.after(() => { for (const room of [...registry.rooms.values()]) room.close(); });
  const clients = names.map(() => client(registry));
  clients[0].say({ t: 'create', name: names[0] });
  const { code } = clients[0].last('joined');
  clients.slice(1).forEach((c, i) => c.say({ t: 'join', code: code.toLowerCase(), name: names[i + 1] }));
  return { registry, code, clients, room: registry.find(code) };
}

test('names are cleaned', () => {
  assert.equal(cleanName('  Ana\u0000\n  B '), 'Ana B');
  assert.equal(cleanName('x'.repeat(50)).length, 16);
  assert.equal(cleanName(5), '');
  assert.equal(cleanName('\u200b'), '');
});

test('players join by code, duplicate names get a number', (t) => {
  const { clients } = roomWith(t, 'Ana', 'ana', 'Emir');
  assert.deepEqual(clients[2].last('room').players.map((p) => p.name), ['Ana', 'ana 2', 'Emir']);
});

test('a wrong code gives an error', () => {
  const c = client(new RoomRegistry());
  c.say({ t: 'join', code: 'ZZZZ', name: 'Ana' });
  assert.equal(c.last('error').code, 'no-room');
});

test('guessing codes gets hung up on', () => {
  const c = client(new RoomRegistry());
  for (let i = 0; i < 15; i++) c.say({ t: 'join', code: 'ZZZZ', name: 'Ana' });
  assert.ok(c.hungUp);
});

test('only the host can start; a reload keeps seat and host role', (t) => {
  const { clients: [ana, ben], room, registry, code } = roomWith(t, 'Ana', 'Ben');
  ben.say({ t: 'start' });
  assert.equal(room.game, null);

  const { you, token } = ana.last('joined');
  ana.session.closed();
  assert.equal(ben.last('room').host, ben.last('joined').you);

  const again = client(registry);
  again.say({ t: 'join', code, name: 'Ana', token });
  assert.equal(again.last('joined').you, you);
  assert.equal(ben.last('room').host, you);
  assert.equal(room.players.size, 2);
  again.say({ t: 'start' });
  assert.ok(room.game);
});

test('starting alone is refused, with a bot it works', (t) => {
  const { clients: [ana], room } = roomWith(t, 'Ana');
  ana.say({ t: 'start' });
  assert.equal(ana.last('error').code, 'too-few');
  ana.say({ t: 'bots', count: 3 });
  assert.equal(room.players.size, 4);
  ana.say({ t: 'start' });
  assert.equal(ana.last('game').k, 'sync');
});

test('bots make way for people in a full room', (t) => {
  const { clients: [ana], room, registry, code } = roomWith(t, 'Ana');
  ana.say({ t: 'bots', count: 999 });
  assert.equal(room.players.size, 24);
  client(registry).say({ t: 'join', code, name: 'Ben' });
  assert.equal(room.players.size, 24);
  assert.ok([...room.players.values()].some((p) => p.name === 'Ben'));
});

test('someone joining mid-round watches, then rides in the next round', (t) => {
  const { clients: [ana], room, registry, code } = roomWith(t, 'Ana', 'Ben');
  ana.say({ t: 'start' });
  const late = client(registry);
  late.say({ t: 'join', code, name: 'Late' });
  const sync = late.last('game');
  assert.equal(sync.k, 'sync');
  assert.equal(sync.riders.length, 2);
  while (room.game.round === 1) room.game.step();
  assert.equal(late.last('game').riders.length, 3);
});

test('the room closes when the last person leaves', (t) => {
  const { clients: [ana], registry } = roomWith(t, 'Ana');
  ana.say({ t: 'bots', count: 5 });
  ana.say({ t: 'start' });
  ana.say({ t: 'leave' });
  assert.equal(registry.rooms.size, 0);
});

test('garbage and floods do not break the server', (t) => {
  const { clients: [ana] } = roomWith(t, 'Ana', 'Ben');
  ana.say({ t: 'start' });
  for (const m of [null, 5, [], {}, { t: 'input' }, { t: 'input', dir: {} }, { t: 'bots', count: 'x' }, { t: 'options' }]) ana.say(m);
  for (let i = 0; i < 100; i++) ana.say({ t: 'ping' });
  assert.ok(ana.hungUp);
});

test('a whole match of 20 bots finishes with consistent scores', () => {
  const players = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, bot: true }));
  let standings = null;
  const overs = [];
  const game = new CometRun({
    players: () => players,
    options: { rounds: 3 },
    broadcast: (m) => { if (m.k === 'over') overs.push(m); },
    sendTo: () => {},
    finish: (s) => { standings = s; },
  });
  let steps = 0;
  while (!standings && steps < 10_000) { game.step(); steps++; }
  assert.equal(overs.length, 3);
  assert.equal(standings.length, 20);
  for (const { id, score } of standings) {
    assert.equal(score, overs.reduce((sum, o) => sum + o.gained[id], 0));
  }
  for (const o of overs) if (o.winner) assert.equal(o.gained[o.winner], 21);
});
