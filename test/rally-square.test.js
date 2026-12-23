import test from 'node:test';
import assert from 'node:assert/strict';
import { RallySquare } from '../src/games/rally-square/game.js';
import {
  BALL_R, MAX_SPEED, SIZE, moveBall, rowDepth, toLocal, toWorld,
} from '../public/games/rally-square/rules.js';

function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// A room stand-in that records what the game sends.
function match(count, options = {}) {
  const room = { players: [], sent: [], direct: [], result: null };
  for (let i = 1; i <= count; i++) room.players.push({ id: i, name: `P${i}`, color: i, bot: false });
  room.game = new RallySquare({
    players: () => room.players,
    options: { ...RallySquare.defaults, ...options },
    broadcast: (m) => room.sent.push(m),
    sendTo: (id, m) => room.direct.push([id, m]),
    finish: (standings) => { room.result = standings; },
    random: seeded(),
  });
  room.run = (seconds) => {
    for (let t = 0; t < seconds * 1000 && !room.result; t += room.game.stepMs) room.game.step();
  };
  room.paddle = (id) => room.game.paddles.find((p) => p.id === id);
  room.teams = () => room.game.court.sides.map((s) => room.game.paddles.filter((p) => p.side === s && !p.standIn).length);
  room.lastSync = () => room.sent.findLast((m) => m.k === 'sync');
  return room;
}

// Puts a single ball right in front of a wall, with nobody able to reach it.
function shootOut(room, side, last) {
  const { game } = room;
  for (const p of game.paddles) p.u = p.to = p.side === side ? SIZE - 110 - p.length / 2 : p.u;
  const [x, y] = toWorld(side, 300, 20);
  const [tx, ty] = toWorld(side, 300, -40);
  game.balls = [{ id: 99, x, y, vx: (tx - x) * 10, vy: (ty - y) * 10, last, wait: 0 }];
  game.step();
  game.step();
}

const duel = { sides: [0, 2], corner: 0 };
const square = { sides: [0, 1, 2, 3], corner: 110 };

test('local and world coordinates match on every side', () => {
  assert.deepEqual(toWorld(0, 200, 30), [200, 970]);
  assert.deepEqual(toWorld(1, 200, 30), [30, 200]);
  assert.deepEqual(toWorld(2, 200, 30), [800, 30]);
  assert.deepEqual(toWorld(3, 200, 30), [970, 800]);
  for (let s = 0; s < 4; s++) assert.deepEqual(toLocal(s, ...toWorld(s, 321, 45)), [321, 45]);
});

test('every side returns even the fastest ball', () => {
  for (let side = 0; side < 4; side++) {
    const [x, y] = toWorld(side, 500, 300);
    const [tx, ty] = toWorld(side, 500, 0);
    const ball = { x, y, vx: ((tx - x) / 300) * MAX_SPEED, vy: ((ty - y) / 300) * MAX_SPEED, last: null };
    const { hits, out } = moveBall(ball, 0.5, [{ id: 'a', side, row: 0, u: 500, length: 100 }], square);
    assert.deepEqual(hits, ['a']);
    assert.equal(out, null);
    assert.equal(ball.last, side);
    assert.ok(toLocal(side, ball.x, ball.y)[1] > rowDepth(0));
  }
});

test('the point of contact steers the ball', () => {
  const shoot = (u) => {
    const ball = { x: u, y: 900, vx: 0, vy: 400, last: null };
    moveBall(ball, 0.3, [{ id: 'a', side: 0, row: 0, u: 500, length: 200 }], duel);
    return ball.vx;
  };
  assert.ok(shoot(420) < -100);
  assert.ok(Math.abs(shoot(500)) < 1);
  assert.ok(shoot(580) > 100);
});

test('walls without a team bounce', () => {
  const ball = { x: 50, y: 500, vx: -400, vy: 10, last: null };
  assert.equal(moveBall(ball, 0.5, [], duel).out, null);
  assert.ok(ball.vx > 0 && ball.x >= BALL_R);
});

test('no ball can get stuck between the corner blocks', () => {
  const random = seeded(7);
  for (let i = 0; i < 2000; i++) {
    const a = random() * Math.PI * 2;
    const ball = { x: 500, y: 500, vx: Math.cos(a) * 400, vy: Math.sin(a) * 400, last: null };
    assert.notEqual(moveBall(ball, 15, [], square).out, null, `angle ${a}`);
  }
});

test('teams are even, and bots stand in for empty ones', () => {
  assert.deepEqual(match(2).teams(), [1, 1]);
  assert.deepEqual(match(20).teams(), [5, 5, 5, 5]);
  assert.deepEqual(match(20, { teams: 2 }).teams(), [10, 10]);
  const three = match(3);
  assert.deepEqual(three.teams(), [1, 1, 1, 0]);
  assert.equal(three.game.paddles.filter((p) => p.standIn).length, 1);
});

test('people can come and go during a match', () => {
  const room = match(3);
  room.run(5);
  room.players.push({ id: 4, name: 'Late', color: 4, bot: false });
  room.game.onPlayerConnected(4);
  assert.deepEqual(room.teams(), [1, 1, 1, 1]);
  assert.equal(room.lastSync().paddles.length, 4);

  room.game.onPlayerConnected(4); // reload: same seat, only they need the state
  assert.equal(room.direct.length, 1);
  assert.equal(room.game.paddles.length, 4);

  const { side } = room.paddle(1);
  room.game.onPlayerRemoved(1);
  assert.deepEqual(room.game.paddles.filter((p) => p.side === side).map((p) => p.standIn), [true]);
});

test('the last touch scores; own and untouched balls score for all others', () => {
  const room = match(4);
  room.run(4.1);
  shootOut(room, 0, 2);
  assert.deepEqual(room.game.scores, [0, 0, 1, 0]);
  shootOut(room, 0, 0);
  assert.deepEqual(room.game.scores, [0, 1, 2, 1]);
  shootOut(room, 1, null);
  assert.deepEqual(room.game.scores, [1, 1, 3, 2]);
  assert.deepEqual(room.lastSync().goal, { side: 1, scorers: [0, 2, 3] });
});

test('a lead at the end wins, and a tie plays on until somebody leads', () => {
  const lead = match(4);
  lead.run(4.1);
  lead.game.scores = [0, 0, 5, 1];
  lead.game.clock = 0.01;
  lead.game.balls = [];
  lead.game.step();
  assert.equal(lead.lastSync().winner, 2);
  lead.run(6);
  assert.equal(lead.result.length, 4);
  assert.equal(lead.paddle(lead.result[0].id).side, 2);
  assert.equal(lead.result[0].score, 5);

  const tie = match(4);
  tie.run(4.1);
  tie.game.clock = 0.01;
  tie.game.balls = [];
  tie.game.step();
  assert.equal(tie.game.phase, 'play');
  assert.equal(tie.lastSync().golden, true);
  shootOut(tie, 0, 3);
  assert.equal(tie.lastSync().winner, 3);
});

test('bad input is ignored and paddles stay on their wall', () => {
  const room = match(4);
  for (const m of [{}, { to: 'left' }, { to: null }, { to: Infinity }]) room.game.onInput(1, m);
  room.game.onInput(77, { to: 1 });
  room.game.onInput(1, { to: 1e9, n: 4 });
  room.run(2);
  const p = room.paddle(1);
  assert.equal(p.u, SIZE - 110 - p.length / 2);
  assert.equal(p.n, 4);
});

test('a big screen gets the full state', () => {
  const room = match(4);
  room.game.onScreenConnected('screen-1');
  const [[id, message]] = room.direct;
  assert.equal(id, 'screen-1');
  assert.equal(message.k, 'sync');
  assert.equal(room.game.paddles.length, 4);
});

test('teammates get the same score, also when somebody is offline', () => {
  const room = match(8);
  room.run(4.1);
  const all = room.players.map((p) => p.id);
  room.players.pop();
  room.game.scores = [4, 3, 2, 1];
  room.game.clock = 0.01;
  room.game.balls = [];
  room.run(6);
  assert.deepEqual(room.result.map((r) => r.id).sort(), all);
  assert.deepEqual(room.result.map((r) => r.score), [4, 4, 3, 3, 2, 2, 1, 1]);
});

test('options from outside are cleaned', () => {
  assert.deepEqual(RallySquare.cleanOptions(null), RallySquare.defaults);
  assert.deepEqual(RallySquare.cleanOptions({ minutes: 5, teams: 2 }), { minutes: 5, teams: 2 });
  assert.deepEqual(RallySquare.cleanOptions({ minutes: 9e9, teams: 'x' }), RallySquare.defaults);
});

test('twenty people play a whole match with small updates', () => {
  const room = match(20, { minutes: 2 });
  const random = seeded(3);
  for (let i = 0; i < 20_000 && !room.result; i++) {
    for (const { id } of room.players) if (random() < 0.2) room.game.onInput(id, { to: random() * SIZE, n: i % 100 });
    room.game.step();
  }
  assert.equal(room.result.length, 20);
  const updates = room.sent.filter((m) => m.k === 'u');
  assert.ok(updates.some((m) => m.b.length === 4));
  const largest = Math.max(...updates.map((m) => JSON.stringify(m).length));
  assert.ok(largest < 500, `${largest} bytes`);
});

test('bots rally instead of missing every ball', () => {
  const room = match(0, { teams: 4 });
  room.run(60);
  const saves = room.game.paddles.reduce((n, p) => n + p.saves, 0);
  const goals = room.sent.filter((m) => m.goal).length;
  assert.ok(goals > 3 && saves > goals * 1.5, `${saves} saves, ${goals} goals`);
});
