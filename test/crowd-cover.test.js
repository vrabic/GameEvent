import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CATCH_PAY, DIRECTIONS, MISS_COST, OUT_MS, REACH, SPEED, STAND, STEP_MS, figuresFor, placeAt, squareFor,
} from '../public/games/crowd-cover/rules.js';
import { CrowdCover } from '../src/games/crowd-cover/game.js';

function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(count, { bots = 0, seed = 1, options = {} } = {}) {
  const people = Array.from({ length: count + bots }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, bot: i >= count }));
  const present = new Set(people.map((p) => p.id));
  const log = { all: [], to: new Map(), result: null };
  const game = new CrowdCover({
    players: () => people.filter((p) => present.has(p.id)),
    options: CrowdCover.cleanOptions(options),
    broadcast: (m) => log.all.push(structuredClone(m)),
    sendTo: (id, m) => log.to.set(id, [...(log.to.get(id) ?? []), structuredClone(m)]),
    finish: (standings) => { log.result = standings; },
    random: seededRandom(seed),
  });
  return { game, log, people, present, seat: (id) => game.seats.get(id), figureOf: (id) => game.crowd.figures[game.seats.get(id).figure] };
}
const steps = (game, n) => { for (let i = 0; i < n; i++) game.step(); };
const play = (game) => { while (game.phase === 'countdown') game.step(); };
const second = 1000 / STEP_MS;

/** Puts player 1 next to somebody and returns the index of the figure. */
function nextTo(game, index) {
  const own = game.crowd.figures[game.seats.get(1).figure];
  const { x, y } = game.crowd.figures[index];
  Object.assign(own, { x: x + 20, y });
  return index;
}
const computerFigure = (game) => {
  const taken = new Set([...game.seats.values()].map((s) => s.figure));
  return game.crowd.figures.findIndex((_, i) => !taken.has(i));
};

test('there are always more figures than seats, and every place lies on the square', () => {
  for (let people = 2; people <= 24; people++) {
    assert.ok(figuresFor(people) > people * 2.5);
    const square = squareFor(figuresFor(people));
    square.places.forEach((p, i) => assert.equal(placeAt(square, p.x, p.y), i));
  }
});

test('every player starts as a different figure and is the only one to know it', () => {
  const { game, log } = setup(20);
  const figures = [...game.seats.values()].map((s) => s.figure);
  assert.equal(new Set(figures).size, 20);
  for (const seat of game.seats.values()) assert.deepEqual(log.to.get(seat.id).map((m) => [m.k, m.figure]), [['you', seat.figure]]);
});

test('what is broadcast has the same form for every figure and names no owner', () => {
  const { game, log } = setup(6, { bots: 6 });
  play(game);
  for (let i = 0; i < 90 * second; i++) {
    if (i % 17 === 0) game.onInput(1 + (i % 6), i % 2 ? { d: i % 9 } : { x: (i * 37) % 1200, y: (i * 53) % 800 });
    game.step();
  }
  const allowed = {
    sync: ['k', 'n', 'phase', 'ms', 'square', 'figures', 'board', 'call'], go: ['k', 'ms'], m: ['k', 'n', 'f'],
    call: ['k', 'kind', 'place', 'in', 'ms'], hit: ['k', 'i', 'x', 'y', 'who', 'by', 'board'], miss: ['k', 'i', 'by'],
    new: ['k', 'n', 'i', 'x', 'y', 'look'],
  };
  for (const message of log.all) {
    assert.deepEqual(Object.keys(message).sort(), [...allowed[message.k]].sort(), message.k);
    if (message.k !== 'm') continue;
    assert.equal(message.f.length % 4, 0);
    const order = message.f.filter((_, i) => i % 4 === 0);
    assert.deepEqual(order, order.toSorted((a, b) => a - b), 'figures come in fixed order');
    assert.ok(message.f.every((v) => Number.isInteger(v)));
  }
});

test('a big screen and somebody who comes back get no hint either', () => {
  const { game, log } = setup(5);
  play(game);
  game.onScreenConnected('screen-1');
  assert.deepEqual(log.to.get('screen-1').map((m) => m.k), ['sync']);
  assert.ok(!('end' in log.to.get('screen-1')[0]));
  const text = JSON.stringify(log.to.get('screen-1'));
  for (const word of ['figure"', 'steered', 'errand', 'owner', 'points']) assert.ok(!text.includes(word), word);
  assert.ok(log.to.get('screen-1')[0].figures.every((f) => f.length === 5));
});

test('until its player gives a first order, a figure goes on like all others', () => {
  const { game, figureOf } = setup(8, { seed: 5 });
  play(game);
  steps(game, 5 * second);
  assert.ok(game.crowd.figures.every((f) => !f.steered));
  game.onInput(3, { d: 2 });
  assert.deepEqual(game.crowd.figures.filter((f) => f.steered), [figureOf(3)]);
});

test('people and computer figures walk at the same speed in the same eight directions', () => {
  const { game, figureOf } = setup(2);
  play(game);
  const figure = figureOf(1);
  Object.assign(figure, { x: 300, y: 300 });
  game.onInput(1, { x: 500, y: 360 });
  const turns = new Set();
  for (let i = 0; i < 200; i++) {
    const { x, y } = figure;
    game.step();
    const moved = Math.hypot(figure.x - x, figure.y - y);
    assert.ok(moved < 1e-9 || Math.abs(moved - SPEED) < 1e-9);
    turns.add(figure.d);
  }
  assert.ok(Math.hypot(figure.x - 500, figure.y - 360) < SPEED * 2, 'arrives');
  assert.deepEqual([...turns].sort(), [0, 1, STAND]);
});

test('positions in the messages are enough to follow every figure', () => {
  const { game, log } = setup(3, { bots: 5, seed: 3 });
  const paths = log.all[0].figures.map(([x, y, d]) => ({ n: log.all[0].n, x, y, d }));
  let read = 1;
  for (let i = 0; i < 60 * second; i++) {
    game.step();
    for (; read < log.all.length; read++) {
      const m = log.all[read];
      if (m.k === 'm') for (let j = 0; j < m.f.length; j += 4) paths[m.f[j]] = { n: m.n, x: m.f[j + 1], y: m.f[j + 2], d: m.f[j + 3] };
      if (m.k === 'new') paths[m.i] = { n: m.n, x: m.x, y: m.y, d: STAND };
    }
    game.crowd.figures.forEach((f, j) => {
      if (f.gone) return;
      const p = paths[j];
      const far = (game.tick + 1 - p.n) * SPEED;
      const off = Math.hypot(p.x + DIRECTIONS[p.d][0] * far - f.x, p.y + DIRECTIONS[p.d][1] * far - f.y);
      assert.ok(off < 1.5, `figure ${j} is off by ${off}`);
    });
  }
});

test('an errand pays after two seconds of standing, and more each time', () => {
  const { game, seat, figureOf, log } = setup(2);
  play(game);
  const pays = [];
  for (let n = 0; n < 6; n++) {
    const place = game.crowd.square.places[seat(1).errand];
    game.onInput(1, { d: STAND });
    Object.assign(figureOf(1), { x: place.x, y: place.y });
    const before = seat(1).points;
    steps(game, 1.8 * second);
    assert.equal(seat(1).points, before, 'not yet');
    steps(game, 0.4 * second);
    pays.push(seat(1).points - before);
  }
  assert.deepEqual(pays, [10, 15, 20, 25, 30, 30]);
  assert.ok(!log.all.some((m) => JSON.stringify(m).includes('errand')));
});

test('unmasking a player pays, and the player gets a new disguise', () => {
  const { game, seat, log } = setup(3);
  play(game);
  const index = nextTo(game, seat(2).figure);
  seat(2).streak = 3;
  game.onInput(1, { unmask: index });
  assert.equal(seat(1).points, CATCH_PAY);
  assert.equal(seat(2).figure, null);
  assert.equal(seat(2).streak, 0);
  const hit = log.all.at(-1);
  assert.deepEqual([hit.k, hit.i, hit.who, hit.by], ['hit', index, 2, 1]);
  steps(game, OUT_MS / STEP_MS + 1);
  assert.notEqual(seat(2).figure, null);
  assert.equal(game.crowd.figures[index].gone, false, 'somebody else walks in');
  assert.ok(!log.all.slice(log.all.indexOf(hit) + 1).some((m) => m.k !== 'm' && m.k !== 'new' && m.k !== 'call'), 'nobody is told about the new disguise');
});

test('accusing a computer figure costs points and a rest', () => {
  const { game, seat, log } = setup(3);
  play(game);
  const index = nextTo(game, computerFigure(game));
  game.onInput(1, { unmask: index });
  assert.equal(seat(1).points, -MISS_COST);
  assert.deepEqual(log.all.at(-1), { k: 'miss', i: index, by: 1 });
  game.onInput(1, { unmask: index });
  assert.equal(seat(1).points, -MISS_COST, 'too soon');
});

test('nobody can be unmasked from afar, and nonsense is ignored', () => {
  const { game, seat, figureOf } = setup(3);
  play(game);
  Object.assign(figureOf(1), { x: 100, y: 100 });
  Object.assign(figureOf(2), { x: 100 + REACH * 2, y: 100 });
  for (const input of [{ unmask: seat(2).figure }, { unmask: seat(1).figure }, { unmask: 999 }, { unmask: -1 }, { d: 12 }, { d: '1' }, { x: NaN, y: 2 }, { x: 'a' }, {}]) game.onInput(1, input);
  assert.equal(seat(1).points, 0);
  assert.notEqual(seat(2).figure, null);
  game.onInput(77, { d: 1 });
});

test('the figure of somebody who drops out walks on, and they come back as another one', () => {
  const { game, present, seat, log } = setup(3);
  play(game);
  const old = seat(2).figure;
  game.onInput(2, { d: STAND });
  present.delete(2);
  steps(game, second + 1);
  assert.equal(seat(2).figure, null);
  assert.equal(game.crowd.figures[old].steered, false);
  present.add(2);
  game.onPlayerConnected(2);
  assert.notEqual(seat(2).figure, null);
  assert.deepEqual(log.to.get(2).slice(-2).map((m) => m.k), ['sync', 'you']);
  game.onPlayerRemoved(2);
  assert.ok(!game.seats.has(2));
  steps(game, second);
});

test('somebody who joins late gets a figure from the crowd', () => {
  const { game, people, present, seat, log } = setup(3);
  play(game);
  people.push({ id: 9, name: 'Late', color: 9, bot: false });
  present.add(9);
  game.onPlayerConnected(9);
  assert.notEqual(seat(9).figure, null);
  assert.deepEqual(log.to.get(9).map((m) => m.k), ['sync', 'you']);
});

test('computer figures mostly stand still during a freeze', () => {
  const { game } = setup(4, { seed: 8 });
  play(game);
  for (let i = 0; game.call?.kind !== 'freeze'; i++) { assert.ok(i < 200 * second); game.step(); }
  while (game.tick < game.call.from + 1.2 * second) game.step();
  const walking = game.crowd.figures.filter((f) => f.d !== STAND).length;
  assert.ok(walking <= game.crowd.figures.length * 0.15, `${walking} still walk`);
});

for (const seats of [2, 8, 24]) {
  test(`${seats} bots play a whole match`, () => {
    const { game, log } = setup(0, { bots: seats, seed: seats, options: { minutes: 3 } });
    let largest = 0;
    for (let i = 0; !log.result; i++) { assert.ok(i < 220 * second); game.step(); }
    for (const m of log.all) if (m.k === 'm') largest = Math.max(largest, JSON.stringify(m).length);
    assert.equal(log.result.length, seats);
    assert.deepEqual(log.result, log.result.toSorted((a, b) => b.score - a.score));
    assert.ok(largest < 1000);
    const over = log.all.at(-1);
    assert.equal(over.k, 'over');
    assert.equal(over.end.length, seats);
  });
}
