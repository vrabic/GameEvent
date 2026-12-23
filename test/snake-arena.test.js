import test from 'node:test';
import assert from 'node:assert/strict';
import { SnakeArena, POINTS, KNOCKOUT_POINTS, TICKS_PER_SECOND } from '../src/games/snake-arena/arena.js';
import { createModel, applyDelta } from '../public/games/snake-arena/model.js';
import { chooseTurn } from '../src/games/snake-arena/bots.js';
import { SnakeArenaGame } from '../src/games/snake-arena/game.js';

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A running 20x20 game without food, with snakes placed by hand (head first).
function arena(snakes, options) {
  const game = new SnakeArena({
    ...options,
    players: Object.keys(snakes).map((id) => ({ id })),
    width: 20, height: 20, random: seeded(1),
  });
  game.phase = 'playing';
  game.phaseTicks = 1000;
  game.starters = game.snakes.size;
  game.food.clear();
  game.refillFood = () => {};
  for (const [id, { dir, cells }] of Object.entries(snakes)) {
    Object.assign(game.snakes.get(id), { dir, body: cells.map(([x, y]) => game.cell(x, y)) });
  }
  return game;
}
const crashes = (delta) => (delta.crashed ?? []).map(({ id, how, by }) => [id, how, by]);

test('a snake moves, and grows only after eating', () => {
  const game = arena({ a: { dir: 'right', cells: [[5, 5], [4, 5], [3, 5]] } });
  game.food.set(game.cell(6, 5), 'food');
  game.tick();
  const snake = game.snakes.get('a');
  assert.deepEqual(snake.body.map((c) => game.xy(c)), [[6, 5], [5, 5], [4, 5], [3, 5]]);
  assert.equal(snake.score, POINTS.food);
  game.tick();
  assert.equal(snake.body.length, 4);
});

test('reversing is ignored, but two quick turns make a U-turn', () => {
  const game = arena({ a: { dir: 'right', cells: [[5, 5], [4, 5], [3, 5]] } });
  assert.equal(game.turn('a', 'left'), false);
  assert.equal(game.turn('a', 'up'), true);
  assert.equal(game.turn('a', 'left'), true);
  assert.equal(game.turn('a', 'down'), false, 'only two turns are buffered');
  game.tick();
  game.tick();
  assert.deepEqual(game.xy(game.snakes.get('a').body[0]), [4, 4]);
});

test('unknown players and nonsense directions are rejected', () => {
  const game = arena({ a: { dir: 'right', cells: [[5, 5], [4, 5]] } });
  assert.equal(game.turn('nobody', 'up'), false);
  for (const bad of ['constructor', '__proto__', '', null, undefined, 7, {}]) {
    assert.equal(game.turn('a', bad), false);
  }
});

test('walls crash a snake, which turns into food and comes back', () => {
  const game = arena({ a: { dir: 'right', cells: [[19, 5], [18, 5], [17, 5]] } });
  assert.deepEqual(crashes(game.tick()), [['a', 'wall', null]]);
  assert.equal(game.food.size, 2);
  let spawned = false;
  for (let i = 0; i < 3 * TICKS_PER_SECOND; i++) spawned ||= Boolean(game.tick().spawned);
  assert.ok(spawned);
  assert.ok(game.snakes.get('a').alive);
});

test('hitting another snake rewards its owner', () => {
  const game = arena({
    a: { dir: 'right', cells: [[4, 5], [3, 5], [2, 5]] },
    b: { dir: 'up', cells: [[5, 4], [5, 5], [5, 6], [5, 7]] },
  });
  assert.deepEqual(crashes(game.tick()), [['a', 'snake', 'b']]);
  assert.equal(game.snakes.get('b').score, POINTS.knockout);
});

test('head-on collisions crash both, on one cell or swapping cells', () => {
  const sameCell = arena({
    a: { dir: 'right', cells: [[4, 5], [3, 5]] },
    b: { dir: 'left', cells: [[6, 5], [7, 5]] },
  });
  assert.equal(crashes(sameCell.tick()).length, 2);
  const swap = arena({
    a: { dir: 'right', cells: [[4, 5], [3, 5]] },
    b: { dir: 'left', cells: [[5, 5], [6, 5]] },
  });
  assert.equal(crashes(swap.tick()).length, 2);
});

test('following a tail that moves away is safe', () => {
  const game = arena({ a: { dir: 'left', cells: [[5, 5], [5, 6], [6, 6], [6, 5]] } });
  game.snakes.get('a').dir = 'right';
  assert.deepEqual(crashes(game.tick()), []);
});

test('knockout: a crash is final, and outlasting others scores', () => {
  const game = arena({
    a: { dir: 'right', cells: [[4, 5], [3, 5], [2, 5]] },
    b: { dir: 'up', cells: [[5, 4], [5, 5], [5, 6], [5, 7]] },
    c: { dir: 'right', cells: [[8, 15], [7, 15]] },
  }, { knockout: true });
  assert.deepEqual(crashes(game.tick()), [['a', 'snake', 'b']]);
  const score = (id) => game.snakes.get(id).score;
  assert.deepEqual(['a', 'b', 'c'].map(score), [0, KNOCKOUT_POINTS.outlast + KNOCKOUT_POINTS.knockout, KNOCKOUT_POINTS.outlast]);
  let last;
  while (game.phase !== 'over') last = game.tick(); // b reaches the top wall first
  assert.equal(game.snakes.get('a').alive, false);
  assert.equal(last.winner, 'c');
  assert.equal(score('c'), 2 * KNOCKOUT_POINTS.outlast + KNOCKOUT_POINTS.last);
});

test('knockout: nobody wins if the last snakes crash together', () => {
  const game = arena({
    a: { dir: 'right', cells: [[4, 5], [3, 5]] },
    b: { dir: 'left', cells: [[6, 5], [7, 5]] },
  }, { knockout: true });
  assert.equal(game.tick().winner, null);
  assert.equal(game.phase, 'over');
});

test('knockout: the walls close in, take the food and end every round', () => {
  const game = arena({
    a: { dir: 'right', cells: [[4, 0], [3, 0]] },
    b: { dir: 'right', cells: [[4, 10], [3, 10]] },
  }, { knockout: true, closeAfterSeconds: 0 });
  game.setFood(game.cell(9, 0), 'food');
  const delta = game.tick();
  assert.equal(delta.inset, 1);
  assert.deepEqual(crashes(delta), [['a', 'wall', null]]);
  assert.equal(game.food.has(game.cell(9, 0)), false);

  // Snakes that only go round in circles cannot stall a round for ever.
  const circles = new SnakeArena({ players: [{ id: 1 }, { id: 2 }], random: seeded(3), knockout: true });
  let ticks = 0;
  while (circles.phase !== 'over' && ticks < 2000) {
    if (ticks % 2 === 0) {
      for (const { id, dir } of circles.snakes.values()) circles.turn(id, { up: 'right', right: 'down', down: 'left', left: 'up' }[dir]);
    }
    circles.tick();
    ticks += 1;
  }
  assert.equal(circles.phase, 'over');
});

for (const knockout of [false, true]) test(`20 bots play a full round and the browser copy never drifts${knockout ? ' (knockout)' : ''}`, () => {
  for (const seed of [1, 2, 3]) {
    const random = seeded(seed);
    const players = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}` }));
    const game = new SnakeArena({ players, random, roundSeconds: 60, knockout });
    const model = createModel(JSON.parse(JSON.stringify(game.state())));
    let ticks = 0;
    while (game.phase !== 'over') {
      for (const { id } of players) {
        const dir = chooseTurn(game, id);
        if (dir) game.turn(id, dir);
      }
      if (ticks === 100) game.removePlayer('p3');
      if (ticks === 105) game.addPlayer('late');
      if (ticks === 110) {
        game.addPlayer('blink');
        game.removePlayer('blink');
      }
      applyDelta(model, JSON.parse(JSON.stringify(game.tick())));
      const expected = game.state();
      assert.deepEqual([...model.food].sort(), [...game.food].sort());
      assert.deepEqual(
        [...model.snakes.values()].sort((a, b) => a.id.localeCompare(b.id)),
        expected.snakes.sort((a, b) => a.id.localeCompare(b.id)),
      );
      assert.equal(model.inset, game.inset);
      const cells = expected.snakes.flatMap((s) => s.body);
      assert.equal(new Set(cells).size, cells.length, 'no two snakes share a cell');
      ticks += 1;
    }
    if (!knockout) assert.equal(ticks, 63 * TICKS_PER_SECOND);
    assert.equal(model.standings.length, 20);
    assert.ok(model.standings[0].score > 0);
  }
});

function match(players, options = { crash: 'You come back', minutes: 2 }) {
  const sent = [];
  const game = new SnakeArenaGame({
    players: () => players,
    options,
    broadcast: (m) => sent.push(['all', m]),
    sendTo: (id, m) => sent.push([id, m]),
    finish: (standings) => { game.result = standings; },
    random: seeded(5),
  });
  return { game, sent };
}

for (const crash of ['You are out', 'You come back']) test(`a match of 20 bots finishes with sorted standings: ${crash}`, () => {
  const players = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, bot: true }));
  const { game, sent } = match(players, { crash, minutes: 2 });
  assert.equal(sent[0][1].k, 'sync');
  let steps = 0;
  while (!game.result && steps++ < 5000) game.step();
  assert.equal(game.result.length, 20);
  assert.deepEqual(game.result, game.result.toSorted((a, b) => b.score - a.score));
});

test('latecomers get the state and enter with the next tick', () => {
  const players = [{ id: 1, bot: true }, { id: 2, bot: true }];
  const { game, sent } = match(players);
  for (let i = 0; i < 40; i++) game.step();
  players.push({ id: 3, bot: false });
  game.onPlayerConnected(3);
  const [to, sync] = sent.at(-1);
  assert.equal(to, 3);
  assert.equal(sync.snakes.length, 3);
  game.step();
  assert.ok(game.arena.snakes.get(3).alive);
});

test('someone who lost the connection stays out until they return', () => {
  const players = [{ id: 1, bot: true }, { id: 2, bot: false }];
  const { game } = match(players);
  const [lost] = players.splice(1);
  for (let i = 0; i < 300; i++) game.step();
  assert.equal(game.arena.snakes.get(2).alive, false);
  players.push(lost);
  game.onPlayerConnected(2);
  game.step();
  assert.ok(game.arena.snakes.get(2).alive);
});

test('knockout: points add up over the rounds, and latecomers join the next one', () => {
  const players = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, bot: true }));
  const { game, sent } = match(players, { crash: 'You are out', minutes: 5 });
  while (game.arena.phase !== 'playing') game.step();
  players.push({ id: 6, bot: true });
  game.onPlayerConnected(6);
  const [lost] = players.splice(0, 1); // loses the connection but stays in the ranking
  game.step();
  assert.equal(game.arena.snakes.get(6).alive, false);
  while (game.arena.phase !== 'over') game.step();
  const scores = () => game.arena.standings().map(({ id, score }) => [id, score]);
  const before = scores();
  while (game.round === 1) game.step();
  assert.equal(sent.at(-1)[1].k, 'sync');
  assert.equal(sent.at(-1)[1].round, 2);
  assert.deepEqual(scores(), before);
  assert.ok(game.arena.snakes.get(6).alive);
  assert.equal(game.arena.snakes.get(lost.id).alive, false);
});

test('random picks one of the two rules for the match', () => {
  const rules = [0.2, 0.8].map((first) => {
    const rest = seeded(1);
    let calls = 0;
    const game = new SnakeArenaGame({
      players: () => [{ id: 1 }, { id: 2 }], options: SnakeArenaGame.cleanOptions({}),
      broadcast() {}, sendTo() {}, finish() {}, random: () => (calls++ ? rest() : first),
    });
    return game.arena.options.knockout;
  });
  assert.deepEqual(rules, [true, false]);
});

test('a big screen gets the state without becoming a player', () => {
  const { game, sent } = match([{ id: 1, bot: true }, { id: 2, bot: true }]);
  game.onScreenConnected('screen-1');
  const [to, sync] = sent.at(-1);
  assert.equal(to, 'screen-1');
  assert.equal(sync.k, 'sync');
  assert.equal(game.arena.snakes.size, 2);
});

test('odd input and options do no harm', () => {
  const { game } = match([{ id: 1, bot: false }, { id: 2, bot: true }]);
  for (const input of [{}, { dir: null }, { dir: {} }, { dir: '__proto__' }]) game.onInput(1, input);
  game.onInput(99, { dir: 'up' });
  game.step();
  for (const bad of [undefined, null, {}, { crash: 'x', minutes: 999 }]) {
    assert.deepEqual(SnakeArenaGame.cleanOptions(bad), { crash: 'Random', minutes: 3 });
  }
});
