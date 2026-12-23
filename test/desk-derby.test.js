import test from 'node:test';
import assert from 'node:assert/strict';
import { DeskDerby } from '../src/games/desk-derby/game.js';
import { pointAt, tracks } from '../public/games/desk-derby/tracks.js';
import { pitchAt, revsAt } from '../public/games/desk-derby/engine.js';
import {
  CAR_RADIUS, FALL_TICKS, GAS, NITRO, RESET, awayFrom, createCar, pack, stepWorld, unpack,
} from '../public/games/desk-derby/sim.js';

// Always the same sequence, so that a failing race can be repeated.
function seeded(seed = 7) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function match(people, options = { races: 1, laps: 2 }) {
  const m = { people, all: [], direct: [], standings: null };
  m.game = new DeskDerby({
    players: () => m.people,
    options,
    random: seeded(),
    broadcast: (message) => m.all.push(message),
    sendTo: (id, message) => m.direct.push({ id, ...message }),
    finish: (standings) => { m.standings = standings; },
  });
  m.last = (k) => m.all.findLast((x) => x.k === k);
  m.run = (until, limit = 60_000) => {
    let n = 0;
    while (!until() && n++ < limit) m.game.step();
    assert.ok(until(), `not reached after ${limit} steps`);
  };
  m.go = () => m.run(() => m.last('go'));
  return m;
}
const bots = (count, from = 1) => Array.from({ length: count }, (_, i) => ({ id: from + i, bot: true }));
const hold = (car, bits, track, steps) => { for (let i = 0; i < steps; i++) stepWorld(track, [car], () => bits); };

for (const track of tracks) {
  test(`${track.name}: the road is on the table and all 24 cars fit on the grid`, () => {
    for (let i = 0; i < track.n; i++) {
      assert.ok(track.x[i] > track.half / 2 && track.x[i] < track.w - track.half / 2);
      assert.ok(track.y[i] > track.half / 2 && track.y[i] < track.h - track.half / 2);
    }
    const cars = Array.from({ length: 24 }, (_, slot) => createCar(track, slot));
    cars.forEach((a, i) => {
      for (const b of cars.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > CAR_RADIUS * 2);
      for (const s of track.solids) assert.ok(awayFrom(s, a.x, a.y).d > CAR_RADIUS);
    });
  });

  test(`${track.name}: two parts of the road never touch`, () => {
    for (let i = 0; i < track.n; i++) {
      for (let j = i + 1; j < track.n; j++) {
        const along = Math.min(j - i, track.n - j + i);
        const d = Math.hypot(track.x[i] - track.x[j], track.y[i] - track.y[j]);
        if (along > 40) assert.ok(d > track.half * 2, `samples ${i} and ${j} are ${Math.round(d)} apart`);
      }
    }
  });

  test(`${track.name}: every part of the road can be passed`, () => {
    for (let i = 0; i < track.n; i++) {
      const open = [-75, -50, -25, 0, 25, 50, 75].some((side) => {
        const p = pointAt(track, i, side);
        return track.solids.every((s) => awayFrom(s, p.x, p.y).d > CAR_RADIUS + 5);
      });
      assert.ok(open, `blocked at sample ${i}`);
    }
  });
}

test('a car over the edge comes back to the track', () => {
  const [track] = tracks;
  const car = createCar(track, 0);
  Object.assign(car, { y: track.h - 2, a: Math.PI / 2, vy: 300 });
  hold(car, GAS, track, 2);
  assert.ok(car.fall > 0);
  hold(car, GAS, track, FALL_TICKS);
  assert.equal(car.fall, 0);
  assert.ok(car.ghost > 0);
  assert.ok(car.y < track.h - 50);
});

test('nothing pushes a car through a solid thing', () => {
  const [track] = tracks;
  for (const s of track.solids) {
    const car = { ...createCar(track, 0), x: s.x - s.reach - 40, y: s.y, a: 0, vx: 680 };
    for (let i = 0; i < 12; i++) {
      hold(car, GAS, track, 1);
      if (!car.fall) assert.ok(awayFrom(s, car.x, car.y).d > -1, s.kind);
    }
  }
});

test('cutting across the table does not count as progress', () => {
  const [track] = tracks;
  const car = createCar(track, 0);
  const far = pointAt(track, track.n / 2);
  Object.assign(car, { x: far.x, y: far.y });
  const before = car.prog;
  hold(car, 0, track, 40);
  assert.ok(car.off);
  assert.equal(car.prog, before);
  hold(car, 0, track, 60);
  assert.ok(!car.off, 'it is put back by itself');
});

test('one press of nitro uses one nitro', () => {
  const [track] = tracks;
  const car = { ...createCar(track, 0), nitros: 3 };
  hold(car, GAS | NITRO, track, 80);
  assert.equal(car.nitros, 2);
});

test('cars push each other apart, except for ghosts', () => {
  const [track] = tracks;
  const a = createCar(track, 0);
  const b = { ...a, x: a.x + 10 };
  stepWorld(track, [a, b], () => 0);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 29);
  const c = { ...a, ghost: 20 };
  const d = { ...a, x: a.x + 10 };
  stepWorld(track, [c, d], () => 0);
  assert.ok(Math.hypot(c.x - d.x, c.y - d.y) < 11);
});

test('cars survive being sent as numbers', () => {
  const car = { ...createCar(tracks[1], 5), bits: GAS | RESET, nitros: 3, boost: 36, fall: 30, ghost: 60, vx: -321, gone: true };
  const [back] = unpack(pack([car]));
  for (const key of ['bits', 'nitros', 'boost', 'fall', 'ghost', 'vx', 'gone', 'prog']) assert.equal(back[key], car[key], key);
  assert.ok(Math.abs(back.x - car.x) < 0.2);
});

test('24 bots finish a match on all three tables', () => {
  const m = match(bots(24), { races: 3, laps: 2 });
  m.run(() => m.standings);
  const races = m.all.filter((x) => x.k === 'over');
  assert.equal(races.length, 3);
  assert.equal(new Set(m.all.filter((x) => x.k === 'sync').map((x) => x.table)).size, 3);
  for (const { table } of races) {
    assert.equal(table.length, 24);
    assert.ok(table.filter((r) => r.ms).length >= 20, 'most bots should arrive in time');
    assert.deepEqual(table.slice(0, 4).map((r) => r.points), [26, 24, 22, 20]);
  }
  assert.equal(m.standings.length, 24);
  assert.ok(m.standings[0].score >= m.standings[1].score);
  const biggest = Math.max(...m.all.filter((x) => x.k === 's').map((x) => JSON.stringify(x).length));
  assert.ok(biggest < 1200, `a snapshot has ${biggest} bytes`);
});

test('a person drives with the keys they send, and bad input is ignored', () => {
  const m = match([{ id: 1, bot: false }, ...bots(1, 2)]);
  m.go();
  const mine = m.last('sync').seats.indexOf(1);
  const start = m.game.cars[mine].prog;
  for (const bad of [{}, { s: 1 }, { s: 'x', b: 4 }, { s: 1, b: 64 }, { s: 1, b: -1 }, { s: 1, b: 1.5 }]) m.game.onInput(1, bad);
  m.game.onInput(99, { s: 1, b: GAS });
  m.game.step();
  assert.equal(m.game.cars[mine].bits, 0);
  for (let s = 1; s <= 60; s++) { m.game.onInput(1, { s, b: GAS }); m.game.step(); }
  assert.ok(m.game.cars[mine].prog > start + 10);
  assert.ok(m.direct.findLast((x) => x.k === 'ack').q >= 59);
  for (let i = 0; i < 20; i++) m.game.step();
  assert.equal(m.game.cars[mine].bits, 0, 'the gas is released when nothing arrives any more');
});

test('the race ends 30 seconds after the winner for people who are still driving', () => {
  const m = match([{ id: 1, bot: false }, ...bots(3, 2)]);
  m.run(() => m.last('home'));
  const before = m.game.tick;
  m.run(() => m.last('over'));
  assert.ok(Math.abs((m.game.tick - before) * m.game.stepMs - 30_000) < 200);
  const me = m.last('over').table.find((r) => r.id === 1);
  assert.equal(me.ms, null);
  assert.equal(me.points, 0);
});

test('someone who leaves is gone; someone offline stays in the ranking', () => {
  const m = match([{ id: 1, bot: false }, { id: 2, bot: false }, ...bots(2, 3)]);
  m.go();
  m.people = m.people.filter((p) => p.id > 2);
  m.game.onPlayerRemoved(1);
  m.run(() => m.standings);
  assert.deepEqual(m.standings.map((s) => s.id).sort(), [2, 3, 4]);
});

test('late joiners and big screens get the whole race', () => {
  const m = match(bots(4));
  m.go();
  m.game.onPlayerConnected(77);
  m.game.onScreenConnected('screen');
  for (const id of [77, 'screen']) {
    const sync = m.direct.find((x) => x.id === id);
    assert.equal(sync.k, 'sync');
    assert.equal(sync.phase, 'racing');
    assert.equal(sync.cars.length, 4 * 8);
  }
});

test('options are checked', () => {
  assert.deepEqual(DeskDerby.cleanOptions({ races: 6, laps: 5 }), { races: 6, laps: 5 });
  assert.deepEqual(DeskDerby.cleanOptions({ races: 1e9, laps: 'x' }), DeskDerby.defaults);
  assert.deepEqual(DeskDerby.cleanOptions(null), DeskDerby.defaults);
});

test('the engine note follows the speed and drops when the gear changes', () => {
  assert.equal(revsAt(0), 0);
  assert.ok(pitchAt(120) > pitchAt(40));
  assert.ok(pitchAt(131) < pitchAt(129), 'shift into second gear');
  assert.ok(pitchAt(470) > pitchAt(380));
  assert.equal(pitchAt(-100), pitchAt(100));
  for (let v = 0; v < 1500; v += 10) assert.ok(revsAt(v) >= 0 && revsAt(v) <= 1);
});
