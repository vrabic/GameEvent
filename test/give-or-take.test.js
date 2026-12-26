import test from 'node:test';
import assert from 'node:assert/strict';
import { GiveOrTake, rate } from '../src/games/give-or-take/game.js';
import { questions } from '../src/games/give-or-take/questions.js';
import { MAX_VALUE, format, inWords, parse } from '../public/games/give-or-take/number.js';
import { marks, stack, windowAround } from '../public/games/give-or-take/scale.js';

// A match with a record of every message each player and one screen received.
function match(count, { bots = [], ...options } = {}) {
  const m = { here: Array.from({ length: count }, (_, i) => i + 1), inbox: new Map(), standings: null };
  const deliver = (id, message) => {
    if (!m.inbox.has(id)) m.inbox.set(id, []);
    m.inbox.get(id).push(structuredClone(message));
  };
  m.game = new GiveOrTake({
    players: () => m.here.map((id) => ({ id, name: `P${id}`, color: id, bot: bots.includes(id) })),
    isHost: (id) => id === 1,
    options: { ...GiveOrTake.defaults, ...options },
    broadcast: (message) => [...m.here, 'screen'].forEach((id) => deliver(id, message)),
    sendTo: deliver,
    finish: (standings) => { m.standings = standings; },
  });
  m.until = (phase) => { for (let i = 0; i < 5000 && m.game.phase !== phase && !m.standings; i++) m.game.step(); };
  m.last = (id, k) => m.inbox.get(id).findLast((x) => x.k === k);
  m.guess = (id, guess) => m.game.onInput(id, { guess });
  return m;
}

test('every question is complete', () => {
  assert.ok(questions.length >= 60);
  assert.equal(new Set(questions.map((q) => q.q)).size, questions.length);
  for (const q of questions) {
    assert.ok(Number.isInteger(q.a) && q.a > 0 && q.a <= MAX_VALUE, q.q);
    assert.ok(q.q.endsWith('?') && q.fact.endsWith('.'), q.q);
    assert.match(q.src, /^https:\/\//);
    assert.equal(Boolean(q.unit), !q.q.startsWith('In which year'), q.q);
  }
});

test('the closest get the points, equal distances share a place', () => {
  const points = (guesses, answer, times) => rate(guesses, answer, times).map((r) => [r.id, r.place, r.points]);
  assert.deepEqual(points([[1, 90], [2, 500], [3, 110], [4, 95]], 100), [[4, 1, 100], [1, 2, 60], [3, 2, 60], [2, 4, 0]]);
  assert.deepEqual(points([[1, 5], [2, 100]], 100), [[2, 1, 150], [1, 2, 0]]);
  assert.deepEqual(points([[7, 1]], 100, 2), [[7, 1, 200]]);
  assert.deepEqual(points([], 100), []);
  const twenty = rate(Array.from({ length: 20 }, (_, i) => [i, 101 + i]), 100);
  assert.deepEqual(twenty.map((r) => r.points), [100, 60, 40, ...Array(7).fill(20), ...Array(10).fill(0)]);
});

test('neither the answer nor an estimate leaves the server too early', () => {
  const m = match(4, { bots: [4] });
  m.game.onScreenConnected('screen');
  const { a, fact } = m.game.question;
  m.guess(1, 123_456_789);
  m.guess(2, 987_654_321);
  for (let i = 0; i < 100; i++) m.game.step();
  m.game.onPlayerConnected(3);
  const all = [1, 2, 3, 'screen'];
  for (const id of all) {
    for (const message of m.inbox.get(id)) {
      const allowed = { state: ['k', 'phase', 'ms', 'paused', 'round', 'rounds', 'times', 'q', 'unit', 'scores', 'total', 'done'], done: ['k', 'ids'], own: ['k', 'guess'] };
      for (const key of Object.keys(message)) assert.ok(allowed[message.k].includes(key), key);
      if (id !== 1) assert.ok(!JSON.stringify(message).includes('123456789'));
    }
  }
  assert.equal(m.last(1, 'own').guess, 123_456_789);
  assert.equal(m.last('screen', 'own'), undefined);
  m.until('line');
  const line = m.last('screen', 'state');
  assert.ok(!('answer' in line) && !('fact' in line) && !('ranking' in line));
  assert.equal(line.guesses.length, 3);
  assert.ok(line.guesses.every(([, value], i, list) => !i || list[i - 1][1] <= value));
  m.until('truth');
  assert.equal(m.last('screen', 'state').answer, a);
  assert.equal(m.last('screen', 'state').fact, fact);
});

test('an estimate can be changed until the time is up, odd input changes nothing', () => {
  const m = match(2);
  for (const guess of [-1, 1.5, '7', null, NaN, Infinity, MAX_VALUE + 1]) m.guess(1, guess);
  m.game.onInput(1, {});
  assert.equal(m.game.guesses.size, 0);
  m.guess(1, 5);
  m.guess(1, 0);
  assert.equal(m.game.guesses.get(1), 0);
  m.guess(2, 8);
  m.game.step();
  assert.ok(m.last(2, 'state').ms <= 3000, 'everybody has answered');
  m.guess(2, 9);
  m.until('line');
  m.guess(2, 10);
  assert.equal(m.game.guesses.get(2), 9);
});

test('a question nobody answers', () => {
  const m = match(2, { rounds: 5 });
  m.until('truth');
  assert.ok(!m.inbox.get(1).some((x) => x.phase === 'line'));
  assert.deepEqual(m.last(1, 'state').ranking, []);
});

test('only the host pauses and skips ahead', () => {
  const m = match(3);
  m.game.onInput(2, { pause: true });
  assert.equal(m.game.paused, false);
  m.game.onInput(1, { pause: true });
  const left = m.game.msLeft;
  m.game.step();
  m.guess(2, 4);
  assert.equal(m.game.msLeft, left);
  assert.equal(m.game.guesses.size, 0);
  m.game.onInput(1, { pause: false });
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'guess');
  m.until('truth');
  m.game.onInput(2, { next: true });
  assert.equal(m.game.phase, 'truth');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'board');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'guess');
});

test('people come and go', () => {
  const m = match(3);
  m.guess(1, 1);
  m.guess(2, 2);
  m.until('line');
  m.here = [1, 3, 4];
  m.game.onPlayerRemoved(2);
  m.game.onPlayerConnected(4);
  assert.equal(m.last(4, 'state').phase, 'line');
  m.until('truth');
  assert.deepEqual([...m.game.scores.keys()], [1, 3, 4]);
  assert.deepEqual(m.last(4, 'state').ranking.map((r) => r.id), [1]);
});

test('twenty people, most of them bots, play a whole match', () => {
  const bots = Array.from({ length: 19 }, (_, i) => i + 2);
  const m = match(20, { bots, rounds: 12 });
  const seen = new Set();
  let longest = 0;
  for (let i = 0; i < 20_000 && !m.standings; i++) {
    m.game.step();
    seen.add(m.game.question);
    longest = Math.max(longest, JSON.stringify(m.last(1, 'state')).length);
  }
  assert.equal(seen.size, 12);
  assert.equal(m.standings.length, 20);
  assert.ok(m.standings[0].score > 0);
  assert.ok(m.standings.every((s, i, all) => !i || all[i - 1].score >= s.score));
  assert.ok(longest < 3000, `${longest} bytes`);
});

test('options are checked', () => {
  assert.deepEqual(GiveOrTake.cleanOptions({ rounds: 12, seconds: 1 }), { rounds: 12, seconds: 30 });
  assert.deepEqual(GiveOrTake.cleanOptions(null), GiveOrTake.defaults);
});

test('numbers are read and written the same in every country', () => {
  for (const text of ['1500', '1.500', '1,500', '1 500', format(1500), '1500 m']) assert.equal(parse(text), 1500);
  assert.equal(parse('about'), null);
  assert.equal(parse('9'.repeat(24)), MAX_VALUE);
  assert.equal(format(2_500_000), '2\u202f500\u202f000');
  assert.equal(format(1886, true), '1886');
  assert.equal(inWords(2_500_000), '2.5 million');
  assert.equal(inWords(915_103_765), 'about 915.1 million');
  assert.equal(inWords(999_999), null);
});

test('the tape has the answer in the middle and round marks', () => {
  const view = windowAround(100, [90, 95, 120, 9_000_000]);
  assert.equal(view.from + view.to, 200);
  assert.ok(view.to > 120 && view.to < 200);
  assert.deepEqual(marks({ from: -20, to: 220 }, 5), [0, 50, 100, 150, 200]);
  for (const [from, to] of [[1880, 1893], [11.8, 14.2], [0, 9e11]]) {
    const list = marks({ from, to }, 6);
    assert.ok(list.length >= 1 && list.length <= 8 && list.every(Number.isInteger), String(list));
  }
  assert.deepEqual(stack([0, 5, 60, 62], 20, 5), [0, 1, 0, 1]);
  assert.ok(stack(Array(20).fill(7), 20, 5).every((row) => row < 5));
});
