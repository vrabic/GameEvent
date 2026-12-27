import test from 'node:test';
import assert from 'node:assert/strict';
import { GirderGallop } from '../src/games/girder-gallop/game.js';
import { Pacer } from '../src/games/girder-gallop/bots.js';
import { buildCourse, drawSections, sections } from '../public/games/girder-gallop/course.js';
import {
  JUMP, LEFT, RIGHT, ballAt, createRunner, packRunner, step, unpackRunner, wave,
} from '../public/games/girder-gallop/sim.js';

// Always the same sequence, so that a failing race can be repeated.
function seeded(seed = 7) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
const bots = (count, from = 1) => Array.from({ length: count }, (_, i) => ({ id: from + i, bot: true }));

function match(people, options = {}) {
  const m = { people, all: [], direct: [], standings: null };
  m.game = new GirderGallop({
    players: () => m.people,
    options: { ...GirderGallop.defaults, races: 1, length: 4, ...options },
    random: seeded(),
    broadcast: (message) => m.all.push(structuredClone(message)),
    sendTo: (id, message) => m.direct.push({ id, ...structuredClone(message) }),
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

// A browser: runs its own player at once, and its messages arrive late.
function browser(m, id, delaySteps, keysFor) {
  const course = buildCourse(m.last('sync').list, m.last('sync').fromStart);
  const b = { course, runner: createRunner(course), n: 0, post: [] };
  b.step = () => {
    for (let t = 0; t < 3; t++) {
      const keys = keysFor(b);
      b.n++;
      step(course, b.runner, keys, b.n);
      b.post.push({ due: m.game.steps + delaySteps, n: b.n, b: keys, x: b.runner.x, y: b.runner.y });
    }
    while (b.post.length && b.post[0].due <= m.game.steps) m.game.onInput(id, b.post.shift());
    m.game.step();
  };
  return b;
}

for (const [i, section] of sections.entries()) {
  test(`${section.name}: can be passed whenever one arrives`, () => {
    const course = buildCourse([i]);
    const random = seeded(i + 3);
    for (let from = 0; from < 400; from += 57) {
      const runner = createRunner(course);
      const pacer = new Pacer(random, 0.95);
      let n = from;
      while (!runner.done && n < from + 3600) { n++; step(course, runner, pacer.keys(course, runner, n), n); }
      assert.ok(runner.done, `stuck at ${Math.round(runner.x)} when starting at ${from}`);
    }
  });

  test(`${section.name}: the checkpoint is a safe place to stand`, () => {
    // Both on its own and behind a section with another end.
    const course = buildCourse([(i + 1) % sections.length, i]);
    const runner = { ...createRunner(course), x: course.flags[1], flag: 1 };
    for (let n = 1; n < 1500; n++) { step(course, runner, 0, n); assert.ok(!runner.dead && !runner.stun, `hit at tick ${n}`); }
  });
}

test('holding the jump key jumps once, higher than a short tap', () => {
  const course = buildCourse([4]);
  const height = (held) => {
    const r = createRunner(course);
    let top = 0;
    let jumps = 0;
    for (let n = 1; n < 100; n++) { step(course, r, n > 5 && n <= 5 + held ? JUMP : 0, n); top = Math.min(top, r.y); if (r.event === 'jump') jumps++; }
    assert.equal(jumps, 1);
    return -top;
  };
  assert.ok(height(80) > 120);
  assert.ok(height(3) < 70);
});

test('a jump pressed just after the edge or just before landing still counts', () => {
  const course = buildCourse([0]);
  const late = { ...createRunner(course), x: 230 };
  let n = 1;
  while (late.ground >= 0 || n < 3) step(course, late, RIGHT, n++);
  step(course, late, RIGHT, n++);
  step(course, late, RIGHT | JUMP, n++);
  assert.equal(late.event, 'jump');
  const early = { ...createRunner(course), y: -12 };
  let jumped = false;
  step(course, early, JUMP, 1);
  for (let t = 2; t < 40; t++) { step(course, early, JUMP, t); jumped ||= early.event === 'jump'; }
  assert.ok(jumped);
});

test('whoever falls is back at the checkpoint, or at the start if the host wants that', () => {
  for (const fromStart of [false, true]) {
    const course = buildCourse([4, 0], fromStart);
    const r = { ...createRunner(course), x: course.flags[1] - 5 };
    let n = 1;
    while (!r.falls && n < 1000) step(course, r, RIGHT, n++);
    assert.equal(r.flag, 1);
    for (let t = 0; t < 40; t++) step(course, r, 0, n++);
    assert.equal(r.dead, 0);
    assert.equal(r.x, course.flags[fromStart ? 0 : 1]);
  }
});

test('nobody gets through walls', () => {
  const course = buildCourse([0]);
  const r = createRunner(course);
  for (let n = 1; n < 200; n++) step(course, r, LEFT, n);
  assert.ok(r.x > -260 && r.y === 0);
});

test('swings are smooth and balls stay on their rope', () => {
  for (let t = -1; t < 2; t += 0.01) assert.ok(Math.abs(wave(t) - wave(t + 0.001)) < 0.01);
  const p = { x: 0, y: 0, len: 300, swing: 1, period: 170, phase: 0 };
  for (let n = 0; n < 170; n++) { const b = ballAt(p, n); assert.ok(Math.abs(Math.hypot(b.x, b.y) - 300) < 0.01); }
});

test('a runner survives being sent', () => {
  const course = buildCourse([1]);
  const r = createRunner(course);
  for (let n = 1; n < 90; n++) step(course, r, RIGHT | (n % 40 < 25 ? JUMP : 0), n);
  const back = unpackRunner(JSON.parse(JSON.stringify(packRunner(r))));
  for (let n = 90; n < 200; n++) { step(course, r, RIGHT, n); step(course, back, RIGHT, n); }
  assert.deepEqual(back, r);
});

test('races get harder and do not repeat a section', () => {
  const random = seeded();
  for (const length of [4, 6, 8]) {
    let before = [];
    const levels = [];
    for (let race = 1; race <= 5; race++) {
      const list = drawSections(race, 5, length, random, before);
      assert.equal(new Set(list).size, length);
      levels.push(list.reduce((sum, i) => sum + sections[i].level, 0));
      before = list;
    }
    assert.ok(levels[4] > levels[0]);
  }
});

test('24 bots finish a match', () => {
  const m = match(bots(24), { races: 3, length: 6 });
  m.run(() => m.standings);
  const races = m.all.filter((x) => x.k === 'over');
  assert.equal(races.length, 3);
  for (const { table } of races) {
    assert.equal(table.length, 24);
    assert.ok(table.filter((r) => r.n).length >= 16, `only ${table.filter((r) => r.n).length} arrived`);
    assert.equal(table[0].points, 26);
  }
  assert.ok(m.standings[0].score >= m.standings[1].score);
  const biggest = Math.max(...m.all.filter((x) => x.k === 's').map((x) => JSON.stringify(x).length));
  assert.ok(biggest < 600, `a snapshot has ${biggest} bytes`);
});

for (const delay of [0, 4, 12]) {
  test(`with ${delay * 50} ms of delay the server agrees with the browser, and the time is the same`, () => {
    const m = match([{ id: 1, bot: false }, ...bots(1, 2)]);
    m.go();
    const pacer = new Pacer(seeded(4), 0.9);
    const b = browser(m, 1, delay, (me) => pacer.keys(me.course, me.runner, me.n + 1));
    for (let i = 0; i < 4000 && !m.last('over'); i++) b.step();
    assert.ok(b.runner.done);
    assert.equal(m.last('over').table.find((r) => r.id === 1).n, b.runner.done);
    assert.equal(m.direct.filter((x) => x.k === 'fix').length, 0);
  });
}

test('a browser that claims to be elsewhere is corrected', () => {
  const m = match([{ id: 1, bot: false }, ...bots(1, 2)]);
  m.go();
  m.game.step();
  m.game.onInput(1, { n: 3, b: RIGHT, x: 5000, y: 0 });
  m.game.step();
  const fix = m.direct.find((x) => x.k === 'fix');
  assert.equal(fix.n, 3);
  assert.ok(unpackRunner(fix.r).x < 200);
});

test('nobody can run ahead of time or hold time back', () => {
  const m = match([{ id: 1, bot: false }, ...bots(1, 2)]);
  m.go();
  m.game.step();
  m.game.onInput(1, { n: 5000, b: RIGHT, x: 0, y: 0 });
  m.game.step();
  assert.equal(m.game.seats[0].tick, 0);
  for (let i = 0; i < 100; i++) m.game.step();
  assert.ok(m.game.tick - m.game.seats[0].tick <= 90);
  m.game.onInput(1, { n: 20, b: RIGHT, x: 90, y: 0 });
  m.game.step();
  assert.ok(m.direct.some((x) => x.k === 'fix' && x.n > 200));
});

test('bad input is ignored', () => {
  const m = match([{ id: 1, bot: false }, ...bots(1, 2)]);
  m.go();
  m.game.step();
  for (const bad of [{}, { n: 1 }, { n: 1, b: 8, x: 0, y: 0 }, { n: 1, b: -1, x: 0, y: 0 }, { n: 1.5, b: 1, x: 0, y: 0 }, { n: 1, b: 1, x: null, y: 0 }]) m.game.onInput(1, bad);
  m.game.onInput(99, { n: 1, b: 1, x: 0, y: 0 });
  assert.equal(m.game.seats[0].queue.length, 0);
});

test('the race ends 45 seconds after the winner, and the rest is ranked by distance', () => {
  const m = match([{ id: 1, bot: false }, ...bots(5, 2)]);
  m.run(() => m.last('home'));
  const before = m.game.tick;
  m.run(() => m.last('over'));
  assert.ok(Math.abs((m.game.tick - before) / 60 - 45) < 0.2);
  assert.deepEqual(m.last('over').table.at(-1), { id: 1, n: 0, falls: 0, points: 0, place: 6 });
});

test('late joiners run along, big screens get the whole race, leavers are gone', () => {
  const m = match([{ id: 1, bot: false }, ...bots(4, 2)]);
  m.go();
  for (let i = 0; i < 20; i++) m.game.step();
  m.people = [...m.people, { id: 77, bot: false }];
  m.game.onPlayerConnected(77);
  m.game.onScreenConnected('screen');
  const sync = m.direct.find((x) => x.id === 77);
  assert.equal(sync.at, m.game.tick);
  assert.ok(sync.seats.includes(77));
  assert.equal(m.last('join').id, 77);
  assert.equal(m.direct.find((x) => x.id === 'screen').runners.length, 6 * 3);
  m.game.onPlayerRemoved(1);
  m.people = m.people.filter((p) => p.id !== 1);
  m.run(() => m.standings);
  assert.deepEqual(m.standings.map((s) => s.id).sort((a, b) => a - b), [2, 3, 4, 5, 77]);
});

test('options are checked', () => {
  assert.deepEqual(GirderGallop.cleanOptions({ races: 5, length: 8, fall: 'Start' }), { races: 5, length: 8, fall: 'Start' });
  assert.deepEqual(GirderGallop.cleanOptions({ races: 1e9, length: 'x', fall: 3 }), GirderGallop.defaults);
  assert.deepEqual(GirderGallop.cleanOptions(null), GirderGallop.defaults);
});
