import test from 'node:test';
import assert from 'node:assert/strict';
import { WonkyGreens } from '../src/games/wonky-greens/game.js';
import { distanceFrom } from '../src/games/wonky-greens/bots.js';
import { courses } from '../public/games/wonky-greens/courses.js';
import { MOST_STROKES, nameFor, pointsFor } from '../public/games/wonky-greens/rules.js';
import { BALL, HOLE, WET_TICKS, canShoot, createBall, onFloor, pack, shoot, stepBalls, unpack } from '../public/games/wonky-greens/sim.js';

// Always the same sequence, so that a failing match can be repeated.
function seeded(seed = 11) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function match(people, options = { holes: 3, seconds: 45 }) {
  const m = { people, all: [], direct: [], standings: null };
  m.game = new WonkyGreens({
    players: () => m.people, options, random: seeded(),
    broadcast: (message) => m.all.push(message),
    sendTo: (id, message) => m.direct.push({ id, ...message }),
    finish: (standings) => { m.standings = standings; },
  });
  m.last = (k) => m.all.findLast((x) => x.k === k);
  m.run = (until, limit = 20_000) => {
    let n = 0;
    while (!until() && n++ < limit) m.game.step();
    assert.ok(until(), `not reached after ${limit} steps`);
  };
  m.go = () => m.run(() => m.last('go'));
  return m;
}
const person = (id) => ({ id, bot: false });
const bots = (count, from = 1) => Array.from({ length: count }, (_, i) => ({ id: from + i, bot: true }));
const near = (a, b, by = 0.11) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

const field = courses.find((c) => c.name === 'Off the cushion');
const ice = courses.find((c) => c.name === 'Thin ice');
const worm = courses.find((c) => c.name === 'Wormholes');
const ballAt = (course, x, y, more = {}) => ({ ...createBall(course), x, y, homeX: x, homeY: y, solid: true, ...more });
const roll = (course, balls, ticks) => { for (let t = 0; t < ticks; t++) stepBalls(course, balls, t); };

for (const course of courses) {
  test(`${course.name}: the hole can be reached from the tee`, () => {
    assert.ok(onFloor(course, course.tee.x, course.tee.y));
    assert.ok(onFloor(course, course.hole.x, course.hole.y));
    assert.ok(distanceFrom(course, course.tee) < 4000);
    for (const p of course.portals) assert.ok(onFloor(course, p.x, p.y));
  });

  test(`${course.name}: no shot leaves the course or rolls for ever`, () => {
    const random = seeded(5);
    for (let n = 0; n < 60; n++) {
      const ball = createBall(course);
      shoot(ball, random() * Math.PI * 2, 0.4 + random() * 0.6);
      let ticks = 0;
      while (!canShoot(ball) && !ball.sunk && ticks < 1200) {
        stepBalls(course, [ball], 100 + ticks++);
        assert.ok(ball.wet || onFloor(course, ball.x, ball.y));
        assert.ok(Number.isFinite(ball.x + ball.vx + ball.y + ball.vy));
      }
      assert.ok(ticks < 1200, 'still rolling after 20 seconds');
    }
  });
}

test('a ball bounces off a wall and off another ball', () => {
  const ball = ballAt(field, 300, 560, { vy: -600, still: 0 });
  roll(field, [ball], 10);
  assert.ok(ball.vy > 0);
  const [a, b] = [ballAt(field, 300, 670, { vx: 600, still: 0 }), ballAt(field, 360, 670)];
  roll(field, [a, b], 20);
  assert.ok(b.vx > 300 && a.vx < 100);
  assert.ok(b.x - a.x >= BALL * 2 - 0.01);
});

test('balls on the tee do not touch each other', () => {
  const [a, b] = [createBall(field), createBall(field)];
  shoot(a, 0, 0.5);
  roll(field, [a, b], 30);
  assert.ok(a.solid && !b.solid);
  assert.equal(b.x, field.tee.x);
});

test('a slow ball drops into the hole, a fast one jumps over it', () => {
  const slow = ballAt(field, field.hole.x, field.hole.y + 60, { vy: -300, still: 0 });
  roll(field, [slow], 30);
  assert.ok(slow.sunk);
  const fast = ballAt(field, field.hole.x, field.hole.y + 60, { vy: -1600, still: 0 });
  roll(field, [fast], 6);
  assert.ok(!fast.sunk && fast.y < field.hole.y - HOLE);
});

test('a ball that falls into the water comes back to where it lay', () => {
  const water = ice.zones.find((z) => z.kind === 'water' && z.r);
  const ball = ballAt(ice, water.x, water.y + water.r + 30, { vy: -500, still: 0 });
  const { x, y } = ball;
  roll(ice, [ball], 6);
  assert.ok(ball.wet);
  roll(ice, [ball], WET_TICKS + 20);
  assert.deepEqual([ball.x, ball.y, canShoot(ball)], [x, y, true]);
});

test('a portal leads to its other end and does not send the ball straight back', () => {
  const [from, to] = worm.portals;
  const ball = ballAt(worm, from.x - 60, from.y, { vx: 500, still: 0 });
  roll(worm, [ball], 12);
  assert.ok(ball.x > to.x && Math.abs(ball.y - to.y) < 1);
});

test('balls survive being sent as numbers', () => {
  const ball = ballAt(field, 812.34, 99.96, { vx: -1234.4, vy: 5.6, own: true, warp: 6, wet: WET_TICKS, still: 3 });
  const [[i, back]] = unpack(pack(17, ball));
  assert.equal(i, 17);
  for (const key of ['own', 'warp', 'wet', 'still', 'solid', 'sunk']) assert.equal(back[key], ball[key], key);
  near(back.x, ball.x); near(back.y, ball.y); near(back.vx, ball.vx, 0.5);
});

test('fewer strokes give more points, and the first ball in one more', () => {
  assert.deepEqual([pointsFor(1, 2), pointsFor(3, 2), pointsFor(MOST_STROKES, 5), pointsFor(4, 0)], [10, 8, 1, 0]);
  assert.equal(pointsFor(3, 1), 9);
  assert.deepEqual([nameFor(1, 3), nameFor(2, 3), nameFor(3, 3), nameFor(8, 3)], ['Hole in one', 'Birdie', 'Par', '8 strokes']);
});

test('24 bots finish a match, within the limits for messages', () => {
  const m = match(bots(24));
  m.run(() => m.standings);
  assert.equal(m.standings.length, 24);
  assert.ok(m.standings.every((s, i, all) => !i || all[i - 1].score >= s.score));
  const overs = m.all.filter((x) => x.k === 'over');
  assert.equal(overs.length, 3);
  assert.equal(new Set(m.all.filter((x) => x.k === 'sync').map((x) => x.course)).size, 3);
  assert.ok(overs.flatMap((o) => o.table).filter((r) => r.place).length > 45, 'most bots should get there');
  const biggest = Math.max(...m.all.filter((x) => x.k === 's').map((x) => JSON.stringify(x).length));
  assert.ok(biggest < 900, `a message has ${biggest} bytes`);
});

test('a person putts, and bad input is ignored', () => {
  const m = match([person(1), person(2)]);
  m.game.onInput(1, { a: 0, p: 0.5 }); // too early
  m.go();
  for (const bad of [{}, { a: 'x', p: 1 }, { a: 0, p: 0 }, { a: 0, p: 2 }, { a: Infinity, p: 1 }, { a: null, p: NaN }]) m.game.onInput(1, bad);
  m.game.onInput(99, { a: 0, p: 0.5 });
  m.game.step();
  assert.equal(m.last('stroke'), undefined);
  m.game.onInput(1, { a: 0, p: 0.5 });
  m.game.step();
  assert.deepEqual([m.last('stroke').i, m.last('stroke').s], [0, 1]);
  m.game.onInput(1, { a: 0, p: 0.5 }); // still rolling
  for (let i = 0; i < 12; i++) m.game.step();
  assert.equal(m.last('stroke').s, 1);
});

test('after ten strokes the ball is picked up; the hole ends when nobody plays any more', () => {
  const m = match([person(1), person(2)]);
  m.go();
  m.run(() => { for (const id of [1, 2]) m.game.onInput(id, { a: Math.PI, p: 0.04 }); return m.last('over'); });
  const { table } = m.last('over');
  assert.deepEqual(table.map((r) => [r.strokes, r.place, r.points]), [[10, 0, 0], [10, 0, 0]]);
});

test('without any shot the clock ends the hole', () => {
  const m = match([person(1), person(2)]);
  m.go();
  let steps = 0;
  m.run(() => { steps++; return m.last('over'); });
  assert.ok(Math.abs(steps * m.game.stepMs - 45_000) < 300);
});

test('newcomers play at once; someone who left is gone, someone offline stays', () => {
  const m = match([person(1), person(2), person(3)]);
  m.go();
  m.people = [person(1), person(4)];
  m.game.onPlayerRemoved(2);
  m.game.onPlayerConnected(4);
  assert.equal(m.last('join').id, 4);
  const sync = m.direct.find((x) => x.id === 4);
  assert.equal(sync.seats.length, 4);
  assert.equal(sync.phase, 'play');
  m.game.onPlayerConnected(1);
  assert.equal(m.all.filter((x) => x.k === 'join').length, 1, 'whoever returns keeps the seat');
  m.game.onScreenConnected('screen');
  assert.equal(m.direct.at(-1).k, 'sync');
  m.run(() => m.standings);
  assert.deepEqual(m.standings.map((s) => s.id).sort(), [1, 3, 4]);
});

test('options are checked', () => {
  assert.deepEqual(WonkyGreens.cleanOptions({ holes: 9, seconds: 90 }), { holes: 9, seconds: 90 });
  assert.deepEqual(WonkyGreens.cleanOptions({ holes: 1e9, seconds: 'x' }), WonkyGreens.defaults);
  assert.deepEqual(WonkyGreens.cleanOptions(null), WonkyGreens.defaults);
});
