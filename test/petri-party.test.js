import test from 'node:test';
import assert from 'node:assert/strict';
import { Dish, MAX_PIECES, RESPAWN_AFTER, START_MASS, radiusOf } from '../src/games/petri-party/dish.js';
import { PetriParty } from '../src/games/petri-party/game.js';

const DT = 0.05;

function seeded(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A dish without food, spores or start shields, so only the cells matter.
function bareDish(...cells) {
  const dish = new Dish(4, { random: seeded() });
  dish.foodPerSecond = 0;
  dish.food.fill(null);
  dish.buckets.clear();
  dish.spores = [];
  cells.forEach(({ x, y, mass }, i) => {
    dish.addPlayer(i + 1);
    Object.assign(dish.piecesOf(i + 1)[0], { x, y, mass, shieldUntil: 0 });
  });
  return dish;
}

function run(dish, seconds) {
  const eaten = [];
  for (let t = 0; t < seconds; t += DT) eaten.push(...dish.step(DT).eaten);
  return eaten;
}

test('a clearly bigger cell eats a smaller one, which comes back small', () => {
  const dish = bareDish({ x: 0, y: 0, mass: 30 }, { x: 10, y: 0, mass: 20 });
  assert.deepEqual(run(dish, DT), [{ id: 2, by: 1 }]);
  assert.ok(Math.abs(dish.massOf(1) - 50) < 0.1);
  assert.equal(dish.massOf(2), 0);
  run(dish, RESPAWN_AFTER + 0.1);
  assert.equal(dish.massOf(2), START_MASS);
});

test('cells of similar size cannot eat each other', () => {
  const dish = bareDish({ x: 0, y: 0, mass: 23 }, { x: 5, y: 0, mass: 20 });
  assert.deepEqual(run(dish, 1), []);
});

test('a fresh cell is protected for a moment', () => {
  const dish = bareDish({ x: 0, y: 0, mass: 100 }, { x: 5, y: 0, mass: 12 });
  dish.piecesOf(2)[0].shieldUntil = 1;
  assert.deepEqual(run(dish, 0.9), []);
  assert.equal(run(dish, 0.3).length, 1);
});

test('food makes a cell grow and grows back', () => {
  const dish = bareDish({ x: 0, y: 0, mass: 12 });
  dish.food = [{ x: 5, y: 5 }];
  dish.buckets.set(0, new Set([0]));
  assert.deepEqual(dish.step(DT).foodGone, [0]);
  assert.equal(dish.massOf(1), 13);
  dish.foodPerSecond = 20;
  assert.deepEqual(dish.step(DT).foodAdded, [0]);
});

test('splitting keeps the mass, launches forward, and the halves merge again', () => {
  const dish = bareDish({ x: 0, y: 0, mass: 40 });
  dish.aim(1, 500, 0);
  assert.equal(dish.split(1), true);
  assert.equal(dish.massOf(1), 40);
  run(dish, 0.5);
  const [back, front] = dish.piecesOf(1);
  assert.ok(front.x > back.x + 60);
  dish.aim(1, 0.01, 0);
  run(dish, 14);
  assert.equal(dish.piecesOf(1).length, 1);
  assert.ok(Math.abs(dish.massOf(1) - 40) < 0.5);
});

test('small cells cannot split, big ones stop at the piece limit', () => {
  assert.equal(bareDish({ x: 0, y: 0, mass: 20 }).split(1), false);
  const dish = bareDish({ x: 0, y: 0, mass: 5000 });
  for (let i = 0; i < 6; i++) dish.split(1);
  assert.equal(dish.piecesOf(1).length, MAX_PIECES);
});

test('a big cell bursts on a spore, a small one hides in it', () => {
  const small = bareDish({ x: 0, y: 0, mass: 50 });
  small.spores = [{ x: 0, y: 0 }];
  assert.deepEqual(small.step(DT).spores, []);
  const big = bareDish({ x: 0, y: 0, mass: 200 });
  big.spores = [{ x: 0, y: 0 }];
  assert.deepEqual(big.step(DT).spores, [0]);
  assert.equal(big.piecesOf(1).length, MAX_PIECES);
  assert.ok(Math.abs(big.massOf(1) - 200) < 0.1);
});

test('nobody leaves the dish', () => {
  const dish = bareDish({ x: 0, y: 0, mass: 12 });
  dish.aim(1, 1e9, 1e9);
  run(dish, 20);
  const [cell] = dish.piecesOf(1);
  assert.ok(Math.hypot(cell.x, cell.y) <= dish.radius - radiusOf(cell.mass) * 0.6 + 1);
});

function match(players, options = { minutes: 2 }) {
  const m = { all: [], direct: new Map(), standings: null };
  m.game = new PetriParty({
    players: () => players,
    options,
    random: seeded(7),
    broadcast: (message) => m.all.push(message),
    sendTo: (id, message) => m.direct.set(id, [...(m.direct.get(id) ?? []), message]),
    finish: (standings) => { m.standings = standings; },
  });
  m.play = (steps) => { for (let i = 0; i < steps && !m.standings; i++) m.game.step(); };
  return m;
}

const person = (id) => ({ id, bot: false });
const bot = (id) => ({ id, bot: true });

test('options are cleaned', () => {
  for (const bad of [undefined, null, {}, { minutes: 99 }, { minutes: '2' }]) {
    assert.deepEqual(PetriParty.cleanOptions(bad), { minutes: 4 });
  }
  assert.deepEqual(PetriParty.cleanOptions({ minutes: 6 }), { minutes: 6 });
});

test('a match of 20 ends on time with everybody ranked by best size', () => {
  const m = match(Array.from({ length: 20 }, (_, i) => bot(i + 1)));
  m.play(5000);
  assert.equal(m.standings.length, 20);
  const scores = m.standings.map((s) => s.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.ok(scores[0] > START_MASS * 5);
});

test('what a browser is told about the food matches the dish', () => {
  const m = match([person(1), ...Array.from({ length: 9 }, (_, i) => bot(i + 2))]);
  m.play(1500);
  const food = [];
  for (const message of m.all) {
    if (message.k === 'sync') for (let i = 0; i < message.food.length; i += 2) food.push(message.food[i] === null ? null : { x: message.food[i], y: message.food[i + 1] });
    if (message.k !== 'food') continue;
    for (let i = 0; i < (message.add?.length ?? 0); i += 3) food[message.add[i]] = { x: message.add[i + 1], y: message.add[i + 2] };
    for (const slot of message.del ?? []) food[slot] = null;
  }
  assert.deepEqual(food, m.game.dish.food);
});

test('a player only receives cells near them', () => {
  const m = match([person(1), person(2), person(3), person(4)]);
  const put = (id, x) => Object.assign(m.game.dish.piecesOf(id)[0], { x, y: 0 });
  put(1, 0); put(2, 300); put(3, 1000); put(4, -1000);
  m.play(61);
  const { c } = m.direct.get(1).at(-1);
  assert.deepEqual(c.filter((_, i) => i % 6 === 1).sort(), [1, 2]);
});

test('late joiners play at once, and leaving removes the cells', () => {
  const players = [person(1), person(2)];
  const m = match(players);
  m.play(100);
  players.push(person(3));
  m.game.onPlayerConnected(3);
  assert.equal(m.direct.get(3)[0].k, 'sync');
  assert.equal(m.game.dish.piecesOf(3).length, 1);
  m.game.onPlayerRemoved(3);
  assert.equal(m.game.dish.piecesOf(3).length, 0);
  m.play(100);
});

test('someone who lost the connection stops moving', () => {
  const players = [person(1), person(2)];
  const m = match(players);
  m.game.onInput(1, { x: 900, y: 0 });
  m.play(70);
  players.shift();
  m.play(20);
  assert.deepEqual(m.game.dish.players.get(1).aim, { x: 0, y: 0 });
});

test('broken input changes nothing', () => {
  const m = match([person(1), person(2)]);
  m.play(70);
  for (const input of [{}, { x: 'a', y: 1 }, { x: NaN, y: 0 }, { x: Infinity, y: 0 }, { x: {}, y: [] }, { split: 'yes' }]) m.game.onInput(1, input);
  m.game.onInput(99, { x: 1, y: 1 });
  m.game.onInput(99, { split: true });
  assert.deepEqual(m.game.dish.players.get(1).aim, { x: 0, y: 0 });
  assert.equal(m.game.dish.piecesOf(1).length, 1);
});

test('a big screen gets the whole dish, players still do not', () => {
  const m = match([person(1), person(2)]);
  m.game.onScreenConnected('screen-1');
  assert.equal(m.direct.get('screen-1')[0].k, 'sync');
  m.game.dish.piecesOf(1)[0].x = -900;
  m.game.dish.piecesOf(2)[0].x = 900;
  m.play(62);
  assert.equal(m.direct.get('screen-1').at(-1).c.length, 12);
  assert.equal(m.direct.get(1).at(-1).c.length, 6);
});
