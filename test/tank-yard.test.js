import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../public/games/tank-yard/world.js';
import { TankBot } from '../src/games/tank-yard/bots.js';
import { TankYard } from '../src/games/tank-yard/game.js';
import { TankMatch } from '../src/games/tank-yard/match.js';
import {
  BRICK, FLOOR, MAX_HP, STEEL, TANK_RADIUS, TRENCH, arenaSizeFor, createArena,
  driveTank, seededRandom,
} from '../public/games/tank-yard/shared.js';

/** A started match on an empty arena, with tanks at the given places and no shields. */
function setup(places, options = {}) {
  const game = new TankMatch({ players: 4, seed: 1, random: seededRandom(1), ...options });
  const { w, h, tiles } = game.arena;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) tiles[y * w + x] = FLOOR;
  const tanks = places.map(([x, y], i) => {
    game.addPlayer(`p${i}`);
    const tank = game.players.get(`p${i}`);
    return Object.assign(tank, { x, y, hull: 0, turret: 0, shield: 0 });
  });
  while (game.phase === 'countdown') game.tick();
  return { game, tanks };
}

function run(game, ticks) {
  for (let i = 0; i < ticks; i++) game.tick();
}

function setTile(game, x, y, tile) {
  game.arena.tiles[y * game.arena.w + x] = tile;
  if (tile === BRICK) game.brickHp.set(y * game.arena.w + x, 2);
}

test('arenas are symmetric and every floor tile is reachable once bricks are gone', () => {
  for (const players of [2, 10, 20]) {
    for (let seed = 0; seed < 60; seed++) {
      const { tiles, w } = createArena({ ...arenaSizeFor(players), seed });
      assert.deepEqual([...tiles].reverse(), [...tiles]);
      const passable = (i) => tiles[i] === FLOOR || tiles[i] === BRICK;
      const queue = [w + 1];
      const seen = new Set(queue);
      for (const i of queue) {
        for (const n of [i - 1, i + 1, i - w, i + w]) {
          if (passable(n) && !seen.has(n)) seen.add(n) && queue.push(n);
        }
      }
      assert.equal(seen.size, [...tiles.keys()].filter(passable).length, `seed ${seed}`);
    }
  }
});

test('spawn and pickup spots are always free floor', () => {
  const game = new TankMatch({ random: seededRandom(3) });
  for (let i = 0; i < 2000; i++) {
    const { x, y } = game.randomLaneSpot();
    assert.equal(game.arena.tiles[Math.floor(y) * game.arena.w + Math.floor(x)], FLOOR);
  }
});

test('nobody moves or shoots before the countdown ends', () => {
  const game = new TankMatch({ random: seededRandom(1) });
  game.addPlayer('a');
  const { x, y } = game.players.get('a');
  game.input('a', { x: 1, y: 0, aim: 0, fire: true });
  run(game, 60);
  assert.equal(game.phase, 'countdown');
  assert.deepEqual([game.players.get('a').x, game.players.get('a').y], [x, y]);
  assert.equal(game.shells.length, 0);
});

test('three hits destroy a tank, score a point and it comes back', () => {
  const { game, tanks: [a, b] } = setup([[5.5, 5.5], [10.5, 5.5]]);
  for (let hit = 1; hit <= MAX_HP; hit++) {
    game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
    game.input('p0', { x: 0, y: 0, aim: 0, fire: false });
    run(game, 25);
    assert.equal(b.hp, MAX_HP - hit);
  }
  assert.equal(a.kills, 1);
  assert.equal(b.deaths, 1);
  assert.equal(game.takeEvents().kills.length, 1);
  assert.equal(game.takeEvents().kills.length, 0);
  run(game, 75);
  assert.equal(b.hp, MAX_HP);
  assert.equal(b.respawnIn, 0);
  assert.ok(b.shield > 0);
});

test('holding fire is limited by the reload time, rapid fire is faster', () => {
  const shots = (rapid) => {
    const { game, tanks: [a] } = setup([[2.5, 5.5]]);
    a.rapid = rapid;
    let count = 0;
    const fire = game.fire.bind(game);
    game.fire = (p) => { count++; fire(p); };
    for (let i = 0; i < 90; i++) {
      game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
      game.tick();
    }
    return count;
  };
  assert.equal(shots(0), 5);
  assert.ok(shots(1000) >= 11);
});

test('a shell bounces off steel once and can then hit its owner', () => {
  const { game, tanks: [a] } = setup([[5.5, 5.5]]);
  setTile(game, 9, 5, STEEL);
  game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
  game.input('p0', { x: 0, y: 0, aim: 0, fire: false });
  run(game, 30);
  assert.equal(a.hp, MAX_HP - 1);
  assert.equal(game.shells.length, 0);
  a.hp = 1;
  game.damage(a, a);
  assert.equal(a.kills, -1);
});

test('bricks take two shells, trenches let shells through', () => {
  const { game, tanks: [, b] } = setup([[5.5, 5.5], [12.5, 5.5]]);
  setTile(game, 7, 5, BRICK);
  setTile(game, 9, 5, TRENCH);
  const shoot = () => {
    game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
    game.input('p0', { x: 0, y: 0, aim: 0, fire: false });
    run(game, 25);
  };
  shoot();
  assert.equal(game.arena.tiles[5 * game.arena.w + 7], BRICK);
  shoot();
  assert.equal(game.arena.tiles[5 * game.arena.w + 7], FLOOR);
  assert.equal(b.hp, MAX_HP);
  shoot();
  assert.equal(b.hp, MAX_HP - 1);
});

test('firing right up against a wall does not shoot through it', () => {
  const { game, tanks: [a, b] } = setup([[5.55, 5.5], [7.5, 5.5]]);
  setTile(game, 6, 5, STEEL);
  a.x = 6 - TANK_RADIUS;
  game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
  run(game, 30);
  assert.equal(b.hp, MAX_HP);
});

test('tanks never end up inside walls or each other', () => {
  const random = seededRandom(9);
  const game = new TankMatch({ players: 20, seed: 4, random });
  for (let i = 0; i < 20; i++) game.addPlayer(i);
  for (let t = 0; t < 1500; t++) {
    if (t % 15 === 0) {
      for (let i = 0; i < 20; i++) game.input(i, { x: random() * 2 - 1, y: random() * 2 - 1 });
    }
    game.tick();
    for (const p of game.players.values()) {
      const tile = game.arena.tiles[Math.floor(p.y) * game.arena.w + Math.floor(p.x)];
      assert.equal(tile, FLOOR);
    }
  }
});

test('teams are balanced, mates cannot hurt each other, points go to the team', () => {
  const { game, tanks: [a, b, c] } = setup([[5.5, 5.5], [10.5, 9.5], [8.5, 5.5]], { mode: 'Teams' });
  assert.deepEqual([a.team, b.team, c.team], [0, 1, 0]);
  game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
  run(game, 20);
  assert.equal(c.hp, MAX_HP);
  b.hp = 1;
  game.damage(b, a);
  assert.deepEqual(game.teamScore, [1, 0]);
});

test('pickups work and are used up', () => {
  const { game, tanks: [a] } = setup([[5.5, 5.5]]);
  a.hp = 1;
  game.pickups = [{ id: 1, kind: 0, x: 5.5, y: 5.5 }, { id: 2, kind: 1, x: 5.6, y: 5.5 }];
  game.tick();
  assert.equal(a.hp, MAX_HP);
  assert.equal(game.pickups.length, 0);
  game.damage(a, a);
  assert.equal(a.hp, MAX_HP, 'armor takes the hit');
});

test('the match ends with the leader, or everyone tied for the lead, as winner', () => {
  const { game, tanks: [a, b] } = setup([[5.5, 5.5], [10.5, 9.5], [3.5, 9.5]], { duration: 1 });
  a.kills = 2;
  b.kills = 2;
  run(game, 31);
  assert.ok(game.over);
  assert.deepEqual(game.winners, ['p0', 'p1']);
});

test('bad input is ignored and unknown players do no harm', () => {
  const { game, tanks: [a] } = setup([[5.5, 5.5]]);
  for (const bad of [null, 7, 'x', [], {}, { x: 'a', y: NaN, aim: Infinity, fire: 1, seq: 'z' }]) {
    game.input('p0', bad);
  }
  game.input('nobody', { x: 1 });
  game.removePlayer('nobody');
  game.input('p0', { x: 1e9, y: 0 });
  run(game, 10);
  assert.ok(a.x > 5.5 && a.x < 7.5);
  assert.equal(game.shells.length, 0);
});

test('a tank stops when its player goes silent', () => {
  const { game, tanks: [a] } = setup([[2.5, 5.5]]);
  game.input('p0', { x: 1, y: 0 });
  run(game, 50);
  const { x } = a;
  run(game, 30);
  assert.equal(a.x, x);
});

test('a player who leaves mid-match can still have shells in the air', () => {
  const { game, tanks: [, b] } = setup([[5.5, 5.5], [10.5, 5.5]]);
  b.hp = 1;
  game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
  game.tick();
  game.removePlayer('p0');
  run(game, 20);
  assert.equal(b.deaths, 1);
});

test('a player who drops out is off the field and comes back with the same score', () => {
  const { game, tanks: [a, b] } = setup([[5.5, 5.5], [10.5, 5.5]]);
  b.kills = 4;
  game.parkPlayer('p1');
  game.input('p0', { x: 0, y: 0, aim: 0, fire: true });
  run(game, 40);
  assert.equal(b.hp, MAX_HP);
  assert.equal(a.kills, 0);
  assert.equal(game.addPlayer('p1'), b);
  assert.equal(b.away, false);
  assert.equal(b.kills, 4);
});

test('the browser can predict its own tank exactly from the acknowledged input', () => {
  const { game, tanks: [a] } = setup([[5.5, 5.5]]);
  const local = { x: a.x, y: a.y, hull: a.hull };
  for (let seq = 1; seq <= 40; seq++) {
    const move = { x: Math.cos(seq / 9), y: Math.sin(seq / 9) };
    game.input('p0', { ...move, seq });
    game.tick();
    driveTank(game.arena, local, move);
    assert.equal(a.ack, seq);
  }
  assert.ok(Math.hypot(local.x - a.x, local.y - a.y) < 1e-9);
});

function playInRoom({ count = 4, options = TankYard.defaults, bot = false }) {
  const people = Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, bot }));
  const sent = [];
  const direct = [];
  let standings = null;
  const game = new TankYard({
    players: () => people,
    options,
    broadcast: (m) => sent.push(JSON.parse(JSON.stringify(m))),
    sendTo: (id, m) => direct.push([id, JSON.parse(JSON.stringify(m))]),
    finish: (s) => { standings = s; },
    random: seededRandom(5),
  });
  return { game, people, sent, direct, get standings() { return standings; } };
}

test('options are checked', () => {
  assert.deepEqual(TankYard.cleanOptions(), TankYard.defaults);
  assert.deepEqual(TankYard.cleanOptions({ mode: 'x', minutes: 1e9 }), TankYard.defaults);
  assert.deepEqual(TankYard.cleanOptions({ mode: 'Teams', minutes: 5 }), { mode: 'Teams', minutes: 5 });
});

test('a full match with 24 bots runs through and stays small enough to send', () => {
  const room = playInRoom({ count: 24, bot: true });
  let steps = 0;
  while (!room.standings && steps++ < 10000) room.game.step();
  const frames = room.sent.filter((m) => m.k === 'frame').map((m) => JSON.stringify(m).length);
  const average = frames.reduce((a, b) => a + b, 0) / frames.length;
  assert.ok(average < 900, `average ${average} bytes`);
  assert.equal(room.standings.length, 24);
  assert.ok(room.standings.reduce((sum, s) => sum + s.score, 0) > 50);
  assert.ok(room.standings.every((s, i, all) => i === 0 || all[i - 1].score >= s.score));
});

test('the frames alone are enough to follow shells, bricks, pickups and scores', () => {
  const room = playInRoom({ count: 12, bot: true });
  const { match } = room.game;
  const sync = room.sent[0];
  const bricks = [...sync.bricks].map(Number);
  const shells = new Set();
  const scores = new Map();
  let { pickups } = sync;
  let read = 1;
  for (let step = 1; step <= 1800; step++) {
    room.game.step();
    if (room.sent.at(-1).k !== 'frame' || read === room.sent.length) continue;
    for (; read < room.sent.length; read++) {
      const m = room.sent[read];
      for (const [id] of m.shells ?? []) shells.add(id);
      for (const [id] of m.gone ?? []) shells.delete(id);
      for (const [index, hp] of m.bricks ?? []) bricks[match.arena.brickTiles.indexOf(index)] = hp;
      for (const [killer, victim, kills, deaths] of m.kills ?? []) {
        scores.set(killer, { ...scores.get(killer), kills });
        scores.set(victim, { ...scores.get(victim), deaths });
      }
      pickups = m.pickups ?? pickups;
    }
    assert.deepEqual([...shells].sort(), match.shells.map((s) => s.id).sort());
  }
  assert.deepEqual(bricks, [...match.brickHp.values()]);
  assert.deepEqual(pickups.map((p) => p[0]), match.pickups.map((p) => p.id));
  for (const p of match.players.values()) {
    assert.equal(scores.get(p.id)?.kills ?? 0, p.kills);
    assert.equal(scores.get(p.id)?.deaths ?? 0, p.deaths);
  }
});

test('joining late, dropping out, coming back and leaving for good', () => {
  const room = playInRoom({ count: 2, options: { mode: 'Teams', minutes: 2 } });
  room.people.push({ id: 9, name: 'Late', color: 5, bot: false });
  room.game.onPlayerConnected(9);
  assert.equal(room.direct[0][0], 9);
  assert.equal(room.direct[0][1].k, 'sync');
  assert.equal(room.direct[0][1].tanks.length, 3);
  assert.deepEqual(room.sent.at(-1), { k: 'join', id: 9, team: 0 });

  room.people.splice(0, 1);
  for (let i = 0; i < 40; i++) room.game.step();
  assert.equal(room.game.match.players.get(1).away, true);
  room.people.unshift({ id: 1, name: 'P1', color: 0, bot: false });
  room.game.onPlayerConnected(1);
  assert.equal(room.game.match.players.get(1).away, false);

  room.people.splice(0, 1);
  room.game.onPlayerRemoved(1);
  for (let i = 0; i < 40; i++) room.game.step();
  assert.equal(room.game.match.players.has(1), false);
});

test('in teams everyone scores what their team scored, best team first', () => {
  const room = playInRoom({ count: 4, options: { mode: 'Teams', minutes: 2 } });
  room.game.match.teamScore = [3, 8];
  let steps = 0;
  while (!room.standings && steps++ < 10000) room.game.step();
  assert.deepEqual(room.standings.map((s) => s.score), [8, 8, 3, 3]);
});

test('a big screen gets the full state without becoming a player', () => {
  const room = playInRoom({ count: 3 });
  room.game.onScreenConnected('screen-1');
  assert.equal(room.direct[0][0], 'screen-1');
  assert.equal(room.direct[0][1].tanks.length, 3);
  assert.equal(room.game.match.players.size, 3);
  const world = new World(null);
  world.onMessage(room.direct[0][1]);
  world.advance(0.1);
  assert.equal(world.ownTank(), null);
  assert.ok(world.tankAt(1));
});

test('with a slow connection your own tank still moves at once and ends up where the server has it', () => {
  const room = playInRoom({ count: 2 });
  const world = new World(1);
  const LAG = 3; // ticks in each direction, 100 ms
  const down = [];
  const up = [];
  let read = 0;
  let worst = 0;
  for (let t = 0; t < 900; t++) {
    room.game.step();
    for (; read < room.sent.length; read++) down.push({ at: t + LAG, m: room.sent[read] });
    while (down[0]?.at <= t) world.onMessage(down.shift().m);
    if (world.ready) {
      const angle = Math.floor(t / 40) * 1.9;
      const move = { x: Math.cos(angle), y: Math.sin(angle) };
      const before = world.ownTank();
      world.stepLocal(move);
      world.advance(1 / 30);
      up.push({ at: t + LAG, m: { ...move, seq: world.seq } });
      const now = world.ownTank();
      // Never a visible jump: at most a bit more than a tank drives in one tick.
      if (before && now) worst = Math.max(worst, Math.hypot(now.x - before.x, now.y - before.y));
    }
    while (up[0]?.at <= t) room.game.onInput(1, up.shift().m);
  }
  assert.ok(worst < 0.25, `jumped ${worst} tiles`);
  assert.ok(world.history.length <= 2 * LAG + 3, `${world.history.length} unanswered inputs`);
});
