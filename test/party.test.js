import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomRegistry } from '../src/platform/registry.js';
import { Session } from '../src/platform/session.js';
import { Evening, pointsFor, withPlaces } from '../src/platform/evening.js';
import { games } from '../src/games/index.js';

// A game that ends when the test says so.
class Stub {
  static id = 'stub';
  static title = 'Stub';
  static minPlayers = 1;
  static bots = true;
  static defaults = {};
  static cleanOptions() { return {}; }
  stepMs = 1000;
  constructor(api) { Object.assign(this, api); this.screens = []; }
  step() {}
  onInput() {}
  onPlayerConnected() {}
  onPlayerRemoved() {}
  onScreenConnected(id) { this.screens.push(id); this.sendTo(id, { k: 'all' }); }
}
games.set(Stub.id, Stub);

function client(registry) {
  const inbox = [];
  const session = new Session(registry, (m) => inbox.push(structuredClone(m)));
  return { inbox, session, say: (m) => session.receive(m), last: (t) => inbox.findLast((m) => m.t === t) };
}

function party(t, names, options) {
  const registry = new RoomRegistry(options);
  t.after(() => { for (const room of [...registry.rooms.values()]) room.close(); });
  const clients = names.map(() => client(registry));
  clients[0].say({ t: 'create', name: names[0], avatar: 3 });
  const { code } = clients[0].last('joined');
  clients.slice(1).forEach((c, i) => c.say({ t: 'join', code, name: names[i + 1] }));
  clients[0].say({ t: 'pick', game: 'stub' });
  const room = registry.find(code);
  const id = (c) => c.last('joined').you;
  const play = (...scores) => {
    clients[0].say({ t: 'start' });
    room.game.finish(scores.map(([c, score]) => ({ id: typeof c === 'number' ? c : id(c), score })));
  };
  return { registry, clients, code, room, id, play };
}
const points = (c) => Object.fromEntries(c.last('room').evening.ranking.map((p) => [p.name, p.points]));

test('points depend on the place alone, ties share it', () => {
  assert.deepEqual([1, 2, 3, 4].map((p) => pointsFor(p, 4)), [100, 70, 40, 10]);
  assert.equal(pointsFor(1, 1), 100);
  assert.deepEqual(withPlaces([{ score: 9 }, { score: 9 }, { score: 1 }]).map((e) => e.place), [1, 1, 3]);
});

test('the ranking adds up over several matches', (t) => {
  const { clients: [ana, ben, cem], play } = party(t, ['Ana', 'Ben', 'Cem']);
  play([ana, 5000], [ben, 20], [cem, 1]);
  assert.deepEqual(points(ben), { Ana: 100, Ben: 55, Cem: 10 });
  play([ben, 3], [cem, 2], [ana, 1]);
  const { matches, ranking } = ben.last('room').evening;
  assert.equal(matches, 2);
  assert.deepEqual(ranking.map(({ name, points, gained, place, was }) => [name, points, gained, place, was]),
    [['Ben', 155, 100, 1, 2], ['Ana', 110, 10, 2, 1], ['Cem', 65, 55, 3, 3]]);
});

test('bots take places but are not ranked', (t) => {
  const { clients: [ana], room, play } = party(t, ['Ana']);
  ana.say({ t: 'bots', count: 2 });
  const [, b1, b2] = [...room.players.keys()];
  play([b1, 9], [ana, 5], [b2, 1]);
  assert.deepEqual(points(ana), { Ana: 55 });
  assert.equal(ana.last('room').result.length, 3);
});

test('the ranking knows who left and gives the points back on return', async (t) => {
  const { registry, code, clients: [ana, ben], play, room, id } = party(t, ['Ana', 'Ben'], { removeAfterMs: 5 });
  play([ben, 2], [ana, 1]);
  const { token } = ben.last('joined');
  const oldId = id(ben);
  ben.session.closed();
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(room.players.size, 1);
  assert.equal(ana.last('room').evening.ranking[0].online, false);
  const again = client(registry);
  again.say({ t: 'join', code, name: 'Benny', token });
  assert.notEqual(id(again), oldId);
  assert.deepEqual(points(ana), { Benny: 100, Ana: 10 });
  assert.equal(ana.last('room').evening.ranking[0].online, true);
});

test('an empty room keeps its ranking for a while, a room without one closes', async (t) => {
  const { registry, code, clients: [ana, ben], play, id } = party(t, ['Ana', 'Ben'], { keepRankingMs: 60 });
  play([ana, 2], [ben, 1]);
  const { token } = ana.last('joined');
  ana.say({ t: 'bots', count: 2 });
  ana.say({ t: 'leave' });
  ben.say({ t: 'leave' });
  assert.equal(registry.rooms.size, 1);
  const again = client(registry);
  again.say({ t: 'join', code, name: 'Ana', token });
  assert.deepEqual(points(again), { Ana: 100, Ben: 10 });
  assert.equal(again.last('room').host, id(again));
  await new Promise((done) => setTimeout(done, 90));
  assert.equal(registry.rooms.size, 1, 'the timer stopped when somebody came back');
  again.say({ t: 'leave' });
  await new Promise((done) => setTimeout(done, 90));
  assert.equal(registry.rooms.size, 0);
});

test('only the host resets the ranking and shows the winner', (t) => {
  const { clients: [ana, ben], play } = party(t, ['Ana', 'Ben']);
  ana.say({ t: 'finale', on: true });
  assert.equal(ana.last('room').finale, false, 'nothing to show yet');
  play([ana, 2], [ben, 1]);
  ben.say({ t: 'finale', on: true });
  assert.equal(ana.last('room').finale, false);
  ana.say({ t: 'finale', on: true });
  assert.equal(ben.last('room').finale, true);
  ana.say({ t: 'start' });
  assert.equal(ben.last('room').finale, false);
  ana.say({ t: 'reset-ranking' });
  assert.equal(ben.last('room').evening.matches, 1, 'not during a match');
});

test('avatars can be chosen, nonsense is ignored', (t) => {
  const { clients: [ana, ben] } = party(t, ['Ana', 'Ben']);
  const avatar = (n) => ben.last('room').players[n].avatar;
  assert.equal(avatar(0), 3);
  assert.notEqual(avatar(1), 3);
  ben.say({ t: 'avatar', avatar: 7 });
  assert.equal(avatar(1), 7);
  for (const bad of [-1, 999, 1.5, '3', null, {}, 'length']) ben.say({ t: 'avatar', avatar: bad });
  assert.equal(avatar(1), 7);
});

test('reactions reach everybody, not faster than allowed', (t) => {
  const { clients: [ana, ben], id } = party(t, ['Ana', 'Ben']);
  for (const reaction of ['length', 99, -1, 2, 2, 2]) ben.say({ t: 'react', reaction });
  assert.deepEqual(ana.inbox.filter((m) => m.t === 'react'), [{ t: 'react', from: id(ben), reaction: 2 }]);
});

test('a screen watches without being a player', (t) => {
  const { registry, code, clients: [ana, ben], room } = party(t, ['Ana', 'Ben']);
  ana.say({ t: 'start' });
  const screen = client(registry);
  screen.say({ t: 'screen', code: code.toLowerCase() });
  assert.equal(screen.last('watching').code, code);
  assert.equal(screen.last('room').players.length, 2);
  assert.equal(screen.last('game').k, 'all');
  assert.equal(room.game.screens.length, 1);
  room.game.broadcast({ k: 'tick' });
  assert.equal(screen.last('game').k, 'tick');
  screen.say({ t: 'react', reaction: 1 });
  screen.say({ t: 'start' });
  screen.say({ t: 'avatar', avatar: 1 });
  assert.equal(ana.last('react'), undefined);
  screen.session.closed();
  assert.equal(room.screens.size, 0);

  const second = client(registry);
  second.say({ t: 'screen', code });
  room.game.finish([]);
  ana.say({ t: 'start' });
  assert.equal(room.game.screens.length, 1, 'a screen that was open before the start is announced too');
  ana.say({ t: 'leave' });
  ben.say({ t: 'leave' });
  assert.ok(second.last('left'), 'the screen hears that the room is gone');
  second.say({ t: 'leave' });
});

test('a screen needs a room that exists', () => {
  const screen = client(new RoomRegistry());
  screen.say({ t: 'screen', code: 'ZZZZ' });
  assert.equal(screen.last('error').code, 'no-room');
});

test('people who left are kept apart from people who play', () => {
  const evening = new Evening();
  evening.add([{ id: 1, name: 'A', points: 100, place: 1 }, { id: 2, name: 'B', points: 10, place: 2 }]);
  evening.move(1, 5);
  evening.move(99, 6);
  assert.deepEqual(evening.ranking().map((p) => p.id), [5, 2]);
});

const contest = (c, id) => c.last('room').contests.find((x) => x.id === id);

test('locations are ranked by the average per person and match', (t) => {
  const { clients: [ana, ben, cem, dan], play } = party(t, ['Ana', 'Ben', 'Cem', 'Dan']);
  ben.say({ t: 'contest', contest: 'place', on: true, teams: ['North', 'South'] });
  assert.equal(contest(ana, 'place').on, false, 'only the host sets it up');
  ana.say({ t: 'contest', contest: 'place', on: true, teams: ['North', ' South ', 'south', 5, ''] });
  assert.deepEqual(contest(ben, 'place').teams, ['North', 'South']);
  for (const [c, team] of [[ana, 0], [ben, 1], [cem, 1], [dan, 1]]) c.say({ t: 'team', contest: 'place', team });
  play([ben, 4], [ana, 3], [cem, 2], [dan, 1]); // 100, 70, 40, 10
  assert.deepEqual(contest(ana, 'place').standings.map(({ name, score, people, place }) => [name, score, people, place]),
    [['North', 70, 1, 1], ['South', 50, 3, 2]]);
  play([ben, 2], [cem, 1]); // Ben 200 in 2, Cem 50 in 2, Dan 10 in 1
  assert.deepEqual(contest(ana, 'place').standings.map((s) => s.score), [70, 52]);
  assert.deepEqual(ana.last('room').players.map((p) => p.teams.place), [0, 1, 1, 1]);
});

test('who plays for men or women stays private', (t) => {
  const { clients: [ana, ben, cem, dan], play } = party(t, ['Ana', 'Ben', 'Cem', 'Dan']);
  ana.say({ t: 'contest', contest: 'gender', on: true });
  for (const [c, team] of [[ana, 0], [ben, 1], [cem, 1], [dan, 0]]) c.say({ t: 'team', contest: 'gender', team });
  assert.deepEqual(ben.last('teams').teams, { gender: 1 });
  assert.deepEqual(ben.last('room').players.map((p) => p.teams), [{}, {}, {}, {}]);
  play([ana, 4], [dan, 3], [ben, 2], [cem, 1]);
  assert.deepEqual(contest(ben, 'gender').standings.map((s) => [s.name, s.score]), [['Women', 85], ['Men', 25]]);
  ben.say({ t: 'team', contest: 'gender', team: null });
  assert.deepEqual(contest(ben, 'gender').standings.map((s) => s.name), ['Women'], 'one person alone is not listed');
  assert.equal(ben.last('room').evening.ranking.length, 4, 'the place in the overall ranking stays');
});

test('teams survive renaming, removing and nonsense', (t) => {
  const { clients: [ana, ben] } = party(t, ['Ana', 'Ben']);
  const setup = (...teams) => ana.say({ t: 'contest', contest: 'place', on: true, teams });
  setup('A', 'B', 'C');
  ben.say({ t: 'team', contest: 'place', team: 2 });
  for (const team of [3, -1, 1.5, '0', undefined, {}]) ben.say({ t: 'team', contest: 'place', team });
  ben.say({ t: 'team', contest: 'toString', team: 0 });
  assert.equal(ben.last('teams').teams.place, 2);
  setup('A', 'B', 'Z');
  assert.equal(ben.last('teams').teams.place, 2);
  setup('Z', 'B');
  assert.equal(ben.last('teams').teams.place, 0);
  setup('B', 'C', 'D');
  assert.deepEqual(ben.last('teams').teams, {});
  setup('B');
  assert.equal(contest(ben, 'place').on, false, 'one team is no contest');
});

test('somebody who dropped out counts for their team and is back in it later', async (t) => {
  const { registry, code, clients: [ana, ben], play } = party(t, ['Ana', 'Ben'], { removeAfterMs: 5 });
  ana.say({ t: 'contest', contest: 'place', on: true, teams: ['A', 'B'] });
  ben.say({ t: 'team', contest: 'place', team: 1 });
  play([ben, 2], [ana, 1]);
  const { token } = ben.last('joined');
  ben.session.closed();
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(contest(ana, 'place').standings[0].name, 'B');
  const again = client(registry);
  again.say({ t: 'join', code, name: 'Ben', token });
  assert.deepEqual(again.last('teams').teams, { place: 1 });
});
