import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ROOMS, WIDTH, consoleNear, createDeck, distancesTo, roomsFor, sees, walk,
} from '../public/games/hull-truth/deck.js';
import { HullTruth } from '../src/games/hull-truth/game.js';

function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A match with everything that was sent, and by whom it could be read. */
function setup(count, { options = {}, bots = false, seed = 1 } = {}) {
  const people = Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, bot: bots }));
  const present = new Set(people.map((p) => p.id));
  const log = { all: [], to: new Map(), result: null };
  const game = new HullTruth({
    players: () => people.filter((p) => present.has(p.id)),
    isHost: () => false,
    options: HullTruth.cleanOptions(options),
    broadcast: (m) => log.all.push(structuredClone(m)),
    sendTo: (id, m) => log.to.set(id, [...(log.to.get(id) ?? []), structuredClone(m)]),
    finish: (standings) => { log.result = standings; },
    random: seededRandom(seed),
  });
  const traitors = game.seats.filter((s) => s.role === 'traitor');
  const crew = game.seats.filter((s) => s.role === 'crew');
  return { game, log, people, present, traitors, crew };
}

const until = (game, phase, limit = 5000) => {
  for (let i = 0; game.phase !== phase; i++) { assert.ok(i < limit, `never got to ${phase}`); game.step(); }
};
const quiet = (game) => { game.random = () => 0.999; }; // no faults on their own

/** Puts somebody in front of a console and does the whole job by hand. */
function workAt(game, seat, index, rig = false) {
  const { spot } = game.deck.consoles[index];
  Object.assign(seat, { x: (spot % WIDTH) + 0.5, y: Math.floor(spot / WIDTH) + 0.5, hx: 0, hy: 0 });
  game.onInput(seat.id, { work: index, rig });
  game.step();
  assert.equal(seat.work?.console, index);
  game.onInput(seat.id, { done: true });
  for (let i = 0; seat.work && i < 100; i++) game.step();
  assert.equal(seat.work, null);
}

test('every console of every ship can be reached from the galley', () => {
  for (const people of [4, 8, 12, 20]) {
    const deck = createDeck(roomsFor(people));
    const galley = (ROOMS[0].y + 2) * WIDTH + ROOMS[0].x + 2;
    assert.equal(deck.consoles.length, (roomsFor(people) - 1) * 4);
    deck.consoles.forEach((c, i) => {
      assert.ok(distancesTo(deck, c.spot)[galley] > 0, `console ${i}`);
      assert.equal(consoleNear(deck, { x: (c.spot % WIDTH) + 0.5, y: Math.floor(c.spot / WIDTH) + 0.5 }), i);
    });
  }
});

test('nobody walks or looks through walls', () => {
  const deck = createDeck(ROOMS.length);
  const body = { x: 26.5, y: 17.5 };
  for (let i = 0; i < 100; i++) walk(deck, body, -1, 0, 0.05);
  assert.ok(body.x > 25.3 && body.x < 25.7);
  assert.equal(sees(deck, { x: 25.5, y: 17.5 }, { x: 22.5, y: 17.5 }), false); // galley and reactor
  assert.equal(sees(deck, { x: 26, y: 13 }, { x: 32, y: 18 }), true);
  assert.equal(sees(deck, { x: 26, y: 13 }, { x: 32, y: 18 }, true), false); // in the dark
});

test('the number of traitors fits the crew', () => {
  for (const [people, wanted, expected] of [[4, 2, 1], [7, 2, 2], [9, 3, 2], [10, 3, 3], [20, 1, 1]]) {
    assert.equal(setup(people, { options: { traitors: wanted } }).traitors.length, expected);
  }
  assert.deepEqual(HullTruth.cleanOptions({ traitors: 9, shifts: 'x', talk: null }), HullTruth.defaults);
});

test('nothing public gives a traitor or a rigged console away', () => {
  const { game, log, traitors, crew } = setup(8);
  game.onScreenConnected('screen-1');
  until(game, 'shift');
  quiet(game);
  game.consoles[0].broken = true;
  game.consoles[1].broken = true;
  const from = log.all.length;
  workAt(game, crew[0], 0);
  workAt(game, traitors[0], 1, true);
  // Both consoles simply work again, that is all there is to see.
  assert.deepEqual([...new Set(log.all.slice(from).map((m) => m.k))], ['ship']);
  assert.match(log.all.at(-1).consoles, /^00/);
  assert.ok(game.consoles[1].rig);

  const open = JSON.stringify([log.all, log.to.get('screen-1')]);
  for (const word of ['traitor"', 'rigged', 'culprits', 'mates', 'fuse']) assert.ok(!open.includes(word), word);
  for (const { id } of crew) {
    const secrets = log.to.get(id).filter((m) => m.k === 'secret');
    assert.ok(secrets.length > 0 && secrets.every((m) => m.role === 'crew' && Object.keys(m).length === 2));
  }
  const known = log.to.get(traitors[1].id).findLast((m) => m.k === 'secret');
  assert.deepEqual([known.mates, known.rigged], [[traitors[0].id], [1]]);
});

test('people get to know only the places of those they see', () => {
  const { game, log, crew } = setup(6);
  until(game, 'shift');
  quiet(game);
  Object.assign(crew[0], { x: 16.5, y: 13.5 }); // reactor
  Object.assign(crew[1], { x: 17.5, y: 14.5 });
  Object.assign(crew[2], { x: 45.5, y: 13.5 }); // bridge
  game.step(); game.step();
  const { p } = log.to.get(crew[0].id).findLast((m) => m.k === 'f');
  assert.deepEqual(p.map(([seat]) => game.seats[seat].id), [crew[0].id, crew[1].id].sort((a, b) => a - b));
});

test('a rigged console blows up and the report names the culprit among others', () => {
  const { game, log, traitors, crew } = setup(8);
  until(game, 'shift');
  quiet(game);
  for (const i of [0, 1, 2]) workAt(game, crew[i], i);
  workAt(game, traitors[0], 3, true);
  const before = game.hull;
  for (let i = 0; i < 400; i++) game.step();
  assert.ok(log.all.some((m) => m.k === 'event' && m.event === 'blast' && m.console === 3));
  assert.ok(before - game.hull >= game.blast);
  const [report] = game.reports;
  assert.equal(report.who.length, game.listSize);
  assert.ok(report.who.includes(traitors[0].id));
  assert.deepEqual(report.who, [...report.who].sort((a, b) => a - b)); // the order tells nothing
});

test('an inspection finds a rig before it blows up', () => {
  const { game, traitors, crew } = setup(8);
  until(game, 'shift');
  quiet(game);
  workAt(game, traitors[0], 0, true);
  workAt(game, crew[0], 0);
  assert.equal(game.consoles[0].rig, null);
  assert.deepEqual([game.reports[0].kind, game.reports[0].by], ['found', crew[0].id]);
  assert.equal(game.hull, 100);
});

test('the crew cannot rig, traitors have to pause, and a job takes its time', () => {
  const { game, traitors, crew } = setup(8);
  until(game, 'shift');
  quiet(game);
  const { spot } = game.deck.consoles[0];
  const place = { x: (spot % WIDTH) + 0.5, y: Math.floor(spot / WIDTH) + 0.5 };
  Object.assign(crew[0], place);
  assert.equal(game.begin(crew[0], 0, true), false);
  assert.equal(game.begin(crew[0], 5, false), false); // too far away
  game.onInput(crew[0].id, { work: 0 });
  game.step();
  game.onInput(crew[0].id, { done: true });
  game.step();
  assert.ok(crew[0].work, 'done at once is not believed');
  Object.assign(traitors[0], place);
  assert.equal(game.begin(traitors[0], 0, true), false); // taken
  for (let i = 0; i < 60; i++) game.step();
  workAt(game, traitors[0], 0, true);
  assert.equal(game.begin(traitors[0], 0, true), false);
});

test('a vote locks up the one with most votes, a tie nobody, and all traitors caught ends it', () => {
  const { game, log, traitors, crew } = setup(8);
  until(game, 'talk');
  game.onInput(crew[0].id, { vote: traitors[0].id });
  game.onInput(crew[1].id, { vote: traitors[1].id });
  assert.ok(!JSON.stringify(log.all.at(-1)).includes('votes'), 'who voted for whom stays closed');
  until(game, 'verdict');
  assert.equal(game.verdict.out, null);

  for (const traitor of traitors) {
    until(game, 'talk');
    for (const seat of game.seats) game.onInput(seat.id, { vote: seat === traitor ? null : traitor.id });
    assert.ok(game.ticksLeft <= 80, 'nobody waits once all have voted');
    until(game, 'verdict');
    assert.deepEqual([game.verdict.out, game.verdict.role], [traitor.id, 'traitor']);
  }
  until(game, 'over');
  assert.equal(game.winner, 'crew');
  for (let i = 0; !log.result && i < 400; i++) game.step();
  assert.equal(log.result.length, 8);
  assert.ok(log.result[0].score >= 120 && log.result.at(-1).score === 0);
});

test('locked up people keep repairing, but neither vote nor rig', () => {
  const { game, traitors, crew } = setup(10);
  until(game, 'shift');
  quiet(game);
  crew[0].jailed = traitors[0].jailed = true;
  workAt(game, crew[0], 0);
  assert.equal(crew[0].repairs, 1);
  assert.deepEqual(game.lastWorkers(1), [], 'a drone is no suspect');
  Object.assign(traitors[0], { x: crew[0].x, y: crew[0].y });
  assert.equal(game.begin(traitors[0], 0, false), false);
  game.onInput(traitors[0].id, { lights: true });
  assert.ok(game.dark > 0);
  until(game, 'talk');
  game.onInput(crew[0].id, { vote: crew[1].id });
  game.onInput(crew[1].id, { vote: crew[0].id }); // already locked up
  assert.equal(game.votes.size, 0);
});

test('people may leave, come back and join late', () => {
  const { game, log, people, present, traitors, crew } = setup(8);
  until(game, 'shift');
  quiet(game);
  present.delete(traitors[0].id);
  game.step();
  present.add(traitors[0].id);
  game.onPlayerConnected(traitors[0].id);
  assert.equal(log.to.get(traitors[0].id).at(-1).role, 'traitor');
  people.push({ id: 99, name: 'Late', color: 9, bot: false });
  present.add(99);
  game.onPlayerConnected(99);
  assert.equal(log.to.get(99).find((m) => m.k === 'secret').role, 'crew');
  assert.ok(log.all.at(-1).seats.includes(99));
  present.delete(crew[0].id);
  game.onPlayerRemoved(crew[0].id);
  for (const { id } of traitors) { present.delete(id); game.onPlayerRemoved(id); }
  game.step();
  assert.deepEqual([game.phase, game.winner], ['over', 'crew']);
});

test('broken input does no harm', () => {
  const { game, crew } = setup(5);
  until(game, 'shift');
  for (const input of [{}, { x: 'a', y: null }, { x: 1e9, y: -1e9 }, { work: -1 }, { work: 1e6 }, { work: 'x' }, { done: true },
    { vote: { a: 1 } }, { leave: true }, { lights: true }]) {
    game.onInput(crew[0].id, input);
    game.step();
  }
  game.onInput(12345, { work: 1 });
  assert.equal(game.dark, 0);
  assert.ok(Number.isFinite(crew[0].x) && Number.isFinite(crew[0].y));
});

test('bots play whole matches of any size', () => {
  for (const count of [4, 9, 20]) {
    const { game, log } = setup(count, { bots: true, seed: count });
    for (let i = 0; !log.result; i++) { assert.ok(i < 20000); game.step(); }
    assert.equal(log.result.length, count);
    assert.ok(game.seats.every((s) => s.repairs > 0));
  }
});
