import test from 'node:test';
import assert from 'node:assert/strict';
import { Arena } from '../src/games/short-fuse/arena.js';
import { ShortFuse } from '../src/games/short-fuse/game.js';
import { Bot } from '../src/games/short-fuse/bots.js';
import { randomFrom, sizeFor, spawnTiles } from '../src/games/short-fuse/map.js';
import { COLLAPSE_START, COUNTDOWN, CRATE, FLAME, FLOOR, FUSE, RUBBLE, UNIT, WALL, isSolid, tileOf } from '../public/games/short-fuse/rules.js';

/** A round without crates, past the countdown. */
function arena(count = 2, options = {}) {
  const game = new Arena(Array.from({ length: count }, (_, i) => `p${i}`), { seed: 1, size: [21, 15], crateShare: 0, ...options });
  run(game, COUNTDOWN);
  return game;
}
const run = (game, ticks) => { for (let i = 0; i < ticks; i++) game.tick(); };
const put = (game, id, x, y) => Object.assign(game.players.get(id), { x: x * UNIT, y: y * UNIT });
const at = (p) => [p.x / UNIT, p.y / UNIT];

test('nobody moves or places bombs during the countdown', () => {
  const game = new Arena(['a', 'b'], { seed: 1, crateShare: 0 });
  const before = at(game.players.get('a'));
  game.input('a', { move: ['right', 'left'] });
  game.input('a', { bomb: [] });
  run(game, COUNTDOWN - 1);
  assert.deepEqual(at(game.players.get('a')), before);
  assert.equal(game.bombs.size, 0);
});

test('walking stops exactly at a wall', () => {
  const game = arena();
  put(game, 'p0', 3, 1);
  game.input('p0', { move: ['left'] });
  run(game, 40);
  assert.deepEqual(at(game.players.get('p0')), [1, 1]);
});

test('a player slightly past an opening slides into it', () => {
  const game = arena();
  const p = game.players.get('p0');
  Object.assign(p, { x: 3 * UNIT + 300, y: UNIT });
  game.input('p0', { move: ['down'] });
  run(game, 6);
  assert.equal(p.x, 3 * UNIT);
  assert.ok(p.y > UNIT);
});

test('holding two keys turns at the next opening', () => {
  const game = arena();
  put(game, 'p0', 2, 1);
  game.input('p0', { move: ['down', 'right'] });
  run(game, 12);
  const p = game.players.get('p0');
  assert.equal(p.x, 3 * UNIT);
  assert.ok(p.y > UNIT);
});

test('a bomb can be left but not re-entered', () => {
  const game = arena();
  put(game, 'p0', 5, 5);
  game.input('p0', { bomb: [] });
  game.input('p0', { move: ['right'] });
  run(game, 10);
  assert.ok(game.players.get('p0').x >= 7 * UNIT);
  game.input('p0', { move: ['left'] });
  run(game, 20);
  assert.deepEqual(at(game.players.get('p0')), [6, 5]);
});

test('the bomb limit counts only bombs that have not gone off', () => {
  const game = arena();
  put(game, 'p0', 5, 5);
  game.input('p0', { bomb: [] });
  put(game, 'p0', 9, 9);
  game.input('p0', { bomb: [] });
  assert.equal(game.bombs.size, 1);
  run(game, FUSE);
  game.input('p0', { bomb: [] });
  assert.equal(game.bombs.size, 1);
});

test('a claimed bomb tile is only accepted next to the player', () => {
  const game = arena();
  Object.assign(game.players.get('p0'), { x: 5 * UNIT + 300, y: 5 * UNIT });
  game.input('p0', { bomb: [6, 5] });
  assert.deepEqual([...game.bombs.values()].map((b) => [b.x, b.y]), [[6, 5]]);
  put(game, 'p1', 9, 9);
  game.input('p1', { bomb: [1, 1] });
  assert.ok(game.bombAt(9, 9));
});

test('the position from the browser is taken over only if it is near and free', () => {
  const game = arena();
  const p = game.players.get('p0');
  const claim = (x, y) => { put(game, 'p0', 5, 5); game.input('p0', { move: [], at: [x, y] }); return [p.x, p.y]; };
  assert.deepEqual(claim(5440, 5000), [5440, 5000]);
  for (const [x, y] of [[7000, 5000], [5300, 5300], [5000.5, 5000], ['5', null], [NaN, 5000]]) assert.deepEqual(claim(x, y), [5000, 5000]);
  game.grid[game.index(6, 5)] = CRATE;
  assert.deepEqual(claim(5440, 5000), [5000, 5000]);
});

test('a blast stops at pillars and breaks only the first crate', () => {
  const game = arena();
  put(game, 'p0', 5, 5);
  put(game, 'p1', 19, 13);
  game.players.get('p0').range = 4;
  game.grid[game.index(7, 5)] = CRATE;
  game.grid[game.index(8, 5)] = CRATE;
  game.input('p0', { bomb: [] });
  put(game, 'p0', 1, 13);
  run(game, FUSE);
  assert.notEqual(game.tileAt(7, 5), CRATE);
  assert.equal(game.tileAt(8, 5), CRATE);
  assert.ok(game.flames.has(game.index(5, 1)));
  assert.ok(!game.flames.has(game.index(8, 5)));
  assert.equal(game.tileAt(4, 4), WALL);
});

test('bombs set each other off, and each keeps its owner', () => {
  const game = arena(3);
  game.players.get('p1').bombs = 2;
  put(game, 'p0', 5, 5);
  game.input('p0', { bomb: [] });
  run(game, 20);
  put(game, 'p1', 7, 5);
  game.input('p1', { bomb: [] });
  put(game, 'p0', 1, 13);
  put(game, 'p1', 19, 13);
  put(game, 'p2', 9, 5);
  run(game, FUSE - 20);
  assert.equal(game.bombs.size, 0);
  assert.equal(game.players.get('p2').alive, false);
  assert.equal(game.players.get('p1').kills, 1);
  assert.equal(game.players.get('p0').kills, 0);
});

test('a shield absorbs one blast', () => {
  const game = arena(3);
  put(game, 'p0', 5, 5);
  game.players.get('p0').shield = true;
  game.input('p0', { bomb: [] });
  run(game, FUSE + FLAME);
  assert.equal(game.players.get('p0').alive, true);
  assert.equal(game.players.get('p0').shield, false);
});

test('a kicked bomb slides until something is in the way', () => {
  const game = arena();
  put(game, 'p0', 5, 5);
  put(game, 'p1', 11, 5);
  game.players.get('p0').kick = true;
  game.input('p1', { bomb: [] });
  const bomb = game.bombAt(11, 5);
  put(game, 'p1', 19, 13);
  put(game, 'p0', 10, 5);
  game.grid[game.index(16, 5)] = CRATE;
  game.input('p0', { move: ['right'] });
  run(game, 15);
  assert.deepEqual([bomb.x, bomb.y], [15, 5]);
});

test('picking up power-ups makes the player stronger', () => {
  const game = arena();
  put(game, 'p0', 3, 1);
  ['b', 'f', 's', 'k', 'h'].forEach((kind, i) => { game.grid[game.index(4 + i, 1)] = kind; });
  game.input('p0', { move: ['right'] });
  run(game, 40);
  const { bombs, range, speed, kick, shield } = game.players.get('p0');
  assert.deepEqual({ bombs, range, speed, kick, shield }, { bombs: 2, range: 3, speed: 1, kick: true, shield: true });
  assert.equal(game.tileAt(4, 1), FLOOR);
});

test('the last player standing wins, and leaving counts as out', () => {
  const game = arena(3);
  put(game, 'p0', 5, 5);
  put(game, 'p1', 5, 6);
  put(game, 'p2', 19, 13);
  game.input('p0', { bomb: [] });
  put(game, 'p0', 1, 13);
  run(game, FUSE);
  assert.equal(game.finished, false);
  game.tick();
  game.remove('p2');
  assert.equal(game.finished, true);
  assert.deepEqual(game.standings().map((s) => [s.id, s.place, s.kills]), [['p0', 1, 1], ['p2', 2, 0], ['p1', 3, 0]]);
});

test('players who go out together share the place', () => {
  const game = arena(2);
  put(game, 'p0', 5, 5);
  put(game, 'p1', 6, 5);
  game.input('p0', { bomb: [] });
  run(game, FUSE);
  assert.deepEqual(game.standings().map((s) => s.place), [1, 1]);
});

test('the collapse ends every round', () => {
  const game = arena(2);
  run(game, COLLAPSE_START);
  assert.equal(game.tileAt(1, 1), RUBBLE);
  run(game, 60 * 20);
  assert.equal(game.finished, true);
});

test('bad input is ignored', () => {
  const game = arena(2);
  for (const message of [null, 'x', {}, { move: 'up' }, { move: ['__proto__', 7, null] }, { bomb: ['a', {}] }, { bomb: [1e99, -1] }]) game.input('p0', message);
  game.input('nobody', { bomb: [] });
  run(game, 3);
  assert.deepEqual(game.players.get('p0').wanted, []);
});

test('20 start tiles are distinct and have room to dodge', () => {
  const [w, h] = sizeFor(20);
  const spawns = spawnTiles(w, h, 20);
  assert.equal(new Set(spawns.map(String)).size, 20);
  spawns.forEach(([x, y], i) => spawns.slice(i + 1).forEach(([a, b]) => assert.ok(Math.hypot(a - x, b - y) >= 5)));
});

test('20 bots play full rounds, and replaying the changes gives the server state', () => {
  for (let seed = 1; seed <= 2; seed++) {
    const random = randomFrom(seed);
    const bots = Array.from({ length: 20 }, (_, i) => new Bot(`b${i}`, random));
    const game = new Arena(bots.map((b) => b.id), { seed });
    const view = game.complete();
    const grid = [...view.grid];
    const rows = new Map(view.players.map((r) => [r[0], r]));
    let bytes = 0;
    let ticks = 0;
    let broken = 0;
    while (!game.finished) {
      assert.ok(++ticks < 20 * 200, 'the round must end');
      bots.forEach((b) => b.think(game));
      game.tick();
      const delta = JSON.parse(JSON.stringify(game.changes()));
      bytes += JSON.stringify(delta).length;
      delta.tiles?.forEach(([i, t]) => { if (grid[i] === CRATE) broken++; grid[i] = t; });
      delta.players?.forEach((r) => rows.set(r[0], r));
      for (const p of game.players.values()) {
        if (!p.alive) continue;
        assert.ok(p.x % UNIT === 0 || p.y % UNIT === 0);
        assert.ok(!isSolid(game.tileAt(tileOf(p.x), tileOf(p.y))));
      }
    }
    assert.equal(grid.join(''), game.grid.join(''));
    for (const p of game.players.values()) assert.deepEqual(rows.get(p.slot).slice(0, 3), [p.slot, p.x, p.y]);
    assert.ok(broken > 100, 'bots should open up the map');
    assert.ok(bytes / ticks < 900, `average message was ${Math.round(bytes / ticks)} bytes`);
  }
});

test('a match plays its rounds, lets late players in and ranks everyone', () => {
  const people = [{ id: 1, bot: true }, { id: 2, bot: true }, { id: 3, bot: true }];
  const sent = [];
  let standings = null;
  const game = new ShortFuse({
    players: () => people,
    options: ShortFuse.cleanOptions({ rounds: 3 }),
    broadcast: (message) => sent.push(message),
    sendTo: (id, message) => sent.push({ to: id, ...message }),
    finish: (result) => { standings = result; },
    random: randomFrom(4),
  });
  assert.equal(sent[0].k, 'sync');
  people.push({ id: 4, bot: false });
  game.onPlayerConnected(4);
  assert.equal(sent.at(-1).to, 4);
  assert.deepEqual(sent.at(-1).ids, [1, 2, 3]);
  for (let i = 0; i < 20 * 700 && !standings; i++) game.step();
  const rounds = sent.filter((m) => m.k === 'sync' && !m.to);
  assert.equal(rounds.length, 3);
  assert.deepEqual(rounds[1].ids, [1, 2, 3, 4]);
  assert.deepEqual(standings.map((s) => s.id).sort(), [1, 2, 3, 4]);
  assert.ok(standings.every((s, i) => i === 0 || s.score <= standings[i - 1].score));
  const total = sent.filter((m) => m.k === 'over').flatMap((m) => m.result).reduce((n, r) => n + r.points, 0);
  assert.equal(standings.reduce((n, s) => n + s.score, 0), total);
});

test('options are cleaned', () => {
  assert.deepEqual(ShortFuse.cleanOptions({ rounds: 5 }), { rounds: 5 });
  for (const bad of [undefined, null, { rounds: 999 }, { rounds: '3' }]) assert.deepEqual(ShortFuse.cleanOptions(bad), { rounds: 3 });
});
