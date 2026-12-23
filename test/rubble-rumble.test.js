import assert from 'node:assert/strict';
import { test } from 'node:test';
import { botInput } from '../src/games/rubble-rumble/bots.js';
import { Arena } from '../src/games/rubble-rumble/arena.js';
import { RubbleRumble } from '../src/games/rubble-rumble/game.js';
import { Model } from '../public/games/rubble-rumble/model.js';
import { STEP, TICK_RATE, delta, positionAt } from '../public/games/rubble-rumble/physics.js';

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** A running round without rocks, ships unprotected and lined up. */
function duel(names = ['a', 'b'], options = {}) {
  const game = new Arena({ random: seeded(1), ...options });
  for (const n of names) game.addPlayer(n);
  while (game.phase === 'ready') game.tick();
  game.rocks.clear();
  // A tiny far-away stand-in keeps the arena from refilling itself.
  game.random = () => 0.5;
  names.forEach((n, i) => Object.assign(game.players.get(n), { x: 500 + i * 200, y: 500, a: 0, vx: 0, vy: 0, safeUntil: 0 }));
  game.tickNo += (TICK_RATE - (game.tickNo % TICK_RATE)) % TICK_RATE;
  return game;
}
const run = (game, ticks) => { for (let i = 0; i < ticks; i++) game.tick(); };
const rock = (game, props) => {
  const r = { id: game.nextId++, x: 900, y: 500, vx: 0, vy: 0, t0: game.tickNo, size: 3, armAt: 0, ...props };
  game.rocks.set(r.id, r);
  return r;
};

test('a shot kills, scores and the victim comes back protected', () => {
  const game = duel();
  game.input('a', { seq: 1, turn: 0, thrust: false, fire: true });
  game.input('a', { seq: 2, turn: 0, thrust: false, fire: false }); // a short tap still counts
  run(game, 15);
  const [a, b] = [game.players.get('a'), game.players.get('b')];
  assert.equal(b.alive, false);
  assert.deepEqual([a.score, a.kills, b.deaths], [100, 1, 1]);
  while (!b.alive) game.tick();
  assert.ok(b.safeUntil > game.tickNo);
});

test('start protection blocks shots and ends when you fire', () => {
  const game = duel();
  const b = game.players.get('b');
  b.safeUntil = game.tickNo + 1000;
  game.input('a', { turn: 0, fire: true });
  run(game, 20);
  assert.equal(b.alive, true);
  game.input('b', { turn: 0, fire: true });
  game.tick();
  assert.equal(b.safeUntil, 0);
});

test('shots cross the edge of the world', () => {
  const game = duel();
  Object.assign(game.players.get('a'), { x: game.world.w - 60 });
  Object.assign(game.players.get('b'), { x: 60 });
  game.input('a', { turn: 0, fire: true });
  run(game, 10);
  assert.equal(game.players.get('b').alive, false);
});

test('rocks split twice and the pieces give more points', () => {
  const game = duel(['a']);
  const big = rock(game, { x: 640 });
  game.input('a', { turn: 0, fire: true });
  game.input('a', { turn: 0, fire: false });
  run(game, 6);
  assert.equal(game.rocks.has(big.id), false);
  assert.deepEqual([...game.rocks.values()].map((r) => r.size), [2, 2]);
  assert.equal(game.players.get('a').score, 10);
});

test('a rock destroys a ship, a shield takes one hit', () => {
  const game = duel(['a']);
  const a = game.players.get('a');
  a.shield = true;
  rock(game, { x: a.x, size: 1 });
  game.tick();
  assert.deepEqual([a.alive, a.shield], [true, false]);
  a.safeUntil = 0;
  rock(game, { x: a.x, size: 1 });
  game.tick();
  assert.deepEqual([a.alive, a.score], [false, 0]);
});

test('ramming destroys both, or only the one without a shield', () => {
  for (const shield of [false, true]) {
    const game = duel();
    const [a, b] = [game.players.get('a'), game.players.get('b')];
    b.x = a.x + 10;
    a.shield = shield;
    game.tick();
    assert.deepEqual([a.alive, b.alive, a.kills], [shield, false, shield ? 1 : 0]);
  }
});

test('pickups work', () => {
  const game = duel(['a']);
  const a = game.players.get('a');
  game.pickups.set(99, { id: 99, x: a.x, y: a.y, vx: 0, vy: 0, t0: game.tickNo, kind: 1 });
  game.tick();
  game.input('a', { turn: 0, fire: true });
  game.tick();
  assert.equal(game.shots.size, 3);
});

test('the round ends on time', () => {
  const game = duel(['a', 'b'], { seconds: 5 });
  game.players.get('b').score = 50;
  run(game, 5 * TICK_RATE);
  assert.equal(game.finished, true);
  assert.deepEqual(game.results().map((r) => r.id), ['b', 'a']);
});

test('reconnecting keeps the score', () => {
  const game = duel(['a']);
  game.players.get('a').score = 70;
  game.removePlayer('a');
  game.addPlayer('a');
  assert.equal(game.players.get('a').score, 70);
});

test('nonsense input does no harm', () => {
  const game = duel();
  for (const bad of [null, 5, 'x', {}, { turn: 'left', thrust: 'yes', seq: 1e99 }, { turn: 1e9, seq: NaN }]) game.input('a', bad);
  game.input('nobody', { turn: 1 });
  run(game, 5);
  const a = game.players.get('a');
  assert.ok(Number.isFinite(a.x + a.y + a.a));
  assert.equal(a.input.turn, 1);
});

test('20 bots: updates rebuild the same state as a snapshot, small and fast', (t) => {
  const game = new Arena({ random: seeded(7), seconds: 60 });
  for (let i = 1; i <= 20; i++) game.addPlayer(i);
  const known = { rocks: new Map(), shots: new Map(), pickups: new Map() };
  let bytes = 0;
  let ticks = 0;
  let slowest = 0;
  while (!game.finished) {
    for (const id of game.players.keys()) game.input(id, { seq: ticks, ...botInput(game, id, 0.7) });
    const start = performance.now();
    game.tick();
    slowest = Math.max(slowest, performance.now() - start);
    ticks++;
    if (ticks % 2) continue;
    const text = JSON.stringify(game.update());
    bytes += text.length;
    const m = JSON.parse(text);
    for (const kind of Object.keys(known)) {
      if (m.k === 'full') known[kind].clear();
      for (const row of m[kind] ?? []) known[kind].set(row[0], row);
      for (const id of m.del ?? []) known[kind].delete(id);
    }
    const real = JSON.parse(JSON.stringify(game.snapshot()));
    assert.deepEqual([...known.rocks.values()], real.rocks);
    // Clients drop expired shots by themselves; none may be missing.
    for (const s of real.shots) assert.deepEqual(known.shots.get(s[0]), s);
  }
  const perSecond = bytes / (ticks / TICK_RATE);
  t.diagnostic(`${(perSecond / 1024).toFixed(1)} KB/s per player, slowest tick ${slowest.toFixed(1)} ms, `
    + `${[...game.players.values()].reduce((n, r) => n + r.kills, 0)} kills`);
  assert.ok(perSecond < 20 * 1024);
  assert.ok(game.results()[0].score > 100);
});

test('a match follows who is in the room and ends with a ranking', () => {
  let present = [{ id: 1, bot: false }, { id: 2, bot: true }];
  const sent = [];
  let standings;
  const game = new RubbleRumble({
    players: () => present, options: { minutes: 2 }, random: seeded(3),
    broadcast: (m) => sent.push(m), sendTo: (id, m) => sent.push({ to: id, ...m }), finish: (s) => { standings = s; },
  });
  assert.equal(sent[0].k, 'full');
  assert.equal(sent[0].ships.length, 2);
  run({ tick: () => game.step() }, 200);
  present = [...present, { id: 3, bot: false }];
  game.onPlayerConnected(3);
  assert.deepEqual([sent.at(-1).to, sent.at(-1).k, sent.at(-1).ships.length], [3, 'full', 3]);
  game.onInput(3, { turn: 1, seq: 1 });
  present = present.slice(1);
  run({ tick: () => game.step() }, 60);
  assert.equal(sent.at(-1).ships.length, 2);
  for (let i = 0; i < 5000 && !standings; i++) game.step();
  assert.deepEqual(standings.map((s) => s.id).sort(), [1, 2, 3]); // 1 is only disconnected
  game.onScreenConnected('screen-1');
  assert.deepEqual([sent.at(-1).to, sent.at(-1).k], ['screen-1', 'full']);
});

test('the browser stays in step with the server despite a slow line', () => {
  const DELAY = 3; // ticks each way, together 200 ms
  const arena = new Arena({ random: seeded(5) });
  for (const id of [1, 2, 3]) arena.addPlayer(id);
  const up = [];
  const down = [{ at: DELAY, m: JSON.stringify(arena.update()) }];
  const model = new Model(1, (input) => up.push({ at: now + DELAY, input }));
  const truth = [];
  let worst = 0;
  let now = 0;
  for (; now < 900; now++) {
    while (up[0]?.at <= now) arena.input(1, up.shift().input);
    for (const id of [2, 3]) arena.input(id, { ...botInput(arena, id, 0.8), fire: false });
    arena.players.get(1).safeUntil = Infinity;
    arena.tick();
    const { x, y } = arena.players.get(1);
    truth[now] = { x, y };
    if (now % 2) down.push({ at: now + DELAY, m: JSON.stringify(arena.update()) });
    while (down[0]?.at <= now) model.receive(JSON.parse(down.shift().m));
    model.advance(STEP, { turn: [0, 1, 0, -1][Math.floor(now / 25) % 4], thrust: now % 70 < 40, fire: false });
    // What the player saw a moment ago is what the server works out now.
    const seen = model.ships.get(1);
    if (seen) truth[now].seen = { x: seen.x, y: seen.y };
    const past = truth[now - DELAY]?.seen;
    if (now > 200 && past) worst = Math.max(worst, Math.hypot(delta(past.x, x, arena.world.w), delta(past.y, y, arena.world.h)));
  }
  assert.ok(worst < 16, `off by ${worst.toFixed(1)}`);
});

test('options are checked', () => {
  assert.deepEqual(RubbleRumble.cleanOptions({ minutes: 5 }), { minutes: 5 });
  for (const bad of [null, {}, { minutes: 1e9 }]) assert.deepEqual(RubbleRumble.cleanOptions(bad), { minutes: 3 });
});

test('positions wrap', () => {
  assert.deepEqual(positionAt({ x: 10, y: 10, vx: -30, vy: 0, t0: 0 }, 30, { w: 100, h: 100 }), { x: 80, y: 10 });
});
