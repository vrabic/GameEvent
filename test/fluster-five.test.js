import test from 'node:test';
import assert from 'node:assert/strict';
import { AIR_MS, Attempt, LEVELS, TASKS, markerAt } from '../public/games/fluster-five/tasks.js';
import { FlusterFive, tempo } from '../src/games/fluster-five/game.js';

/** Repeatable random numbers. */
function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// How a good player solves each task: a list of [value, moment], with at most
// one action every 200 ms and nothing in the first 700 ms.
const oneByOne = (values, from = 700) => values.map((v, i) => [v, from + i * 200]);
const pick = (p) => [[p.right, Math.max(700, (p.from ?? 0) + 300)]];
function steer(p) {
  let lane = 1;
  let last = 700;
  return p.waves.flatMap(({ at, safe }) => {
    const to = safe.toSorted((a, b) => Math.abs(a - lane) - Math.abs(b - lane))[0];
    const moves = Array.from({ length: Math.abs(to - lane) }, (_, i) => [Math.sign(to - lane), last + 10 + i * 200]);
    lane = to;
    assert.ok(!moves.length || moves.at(-1)[1] < at, 'there is time to get there');
    last = at;
    return moves;
  });
}
const SOLVE = {
  stop: (p, play) => { for (let at = 700; at < play; at += 10) if (Math.abs(markerAt(p, at) - p.from - p.width / 2) < 0.03) return [[1, at]]; return []; },
  jump: (p) => p.hurdles.map((t) => [1, Math.round(t - AIR_MS / 2)]),
  pump: (p) => oneByOne(Array(p.count).fill(1), 500),
  knock: (p) => oneByOne(Array(p.count).fill(1)),
  'hands-off': () => [],
  signal: (p) => [[1, p.go + 350]],
  pour: (p) => [[1, 600], [0, Math.round(600 + (p.from + p.width / 2) * p.full)]],
  dodge: steer,
  catch: steer,
  echo: (p) => oneByOne(p.order),
  opposite: (p) => oneByOne(p.order),
  letters: (p) => oneByOne(p.order),
  switches: (p) => oneByOne(p.on.flatMap((on, i) => (on ? [] : [i]))),
};

test('every task can be won at every tempo, and never by doing nothing, except hands off', () => {
  const random = randomFrom(1);
  for (const [id, task] of Object.entries(TASKS)) {
    for (const pace of ['Relaxed', 'Normal', 'Frantic']) {
      for (let n = 1; n <= 40; n++) {
        for (let i = 0; i < 12; i++) {
          const { level, play: usual } = tempo(n, pace);
          const play = Math.round(usual * (task.time ?? 1));
          const p = JSON.parse(JSON.stringify(task.make({ random, level, play })));
          const where = `${id}, task ${n}, ${pace}: ${JSON.stringify(p)} in ${play}`;
          const actions = (SOLVE[id] ?? pick)(p, play);
          assert.ok(actions.every(([, at]) => at < play - 100), `too long: ${where}`);
          const good = new Attempt(id, p, play);
          for (const [value, at] of actions) good.act(value, at);
          assert.equal(good.end(), true, where);
          assert.equal(new Attempt(id, p, play).end(), id === 'hands-off', `idle: ${where}`);
        }
      }
    }
  }
  assert.equal(tempo(40).level, LEVELS);
});

test('wrong actions lose', () => {
  const random = randomFrom(2);
  for (const id of ['odd', 'extreme', 'sum', 'shape', 'count', 'wires', 'cups', 'memory', 'echo', 'opposite', 'letters']) {
    const p = TASKS[id].make({ random, level: 3, play: 4500 });
    const attempt = new Attempt(id, p, 4500);
    const right = p.order ? p.order[0] : p.right;
    attempt.act(right === 0 ? 1 : 0, 4000);
    assert.equal(attempt.outcome, false, id);
  }
  const p = TASKS.knock.make({ random, level: 0, play: 5000 });
  const attempt = new Attempt('knock', p, 5000);
  for (let i = 0; i <= p.count; i++) attempt.act(1, 500 + i * 100);
  assert.equal(attempt.outcome, false);
});

test('choosing before there is something to choose does nothing', () => {
  const p = TASKS.cups.make({ random: randomFrom(3), level: 0, play: 5000 });
  const attempt = new Attempt('cups', p, 5000);
  assert.equal(attempt.act((p.right + 1) % 3, p.from - 50), null);
  assert.equal(attempt.act(p.right, p.from + 10), true);
});

function match({ people = 2, bots = 0, options = {}, seed = 1 } = {}) {
  const list = Array.from({ length: people + bots }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, bot: i >= people }));
  const sent = [];
  const direct = [];
  let standings = null;
  const game = new FlusterFive({
    players: () => list, options: FlusterFive.cleanOptions(options), random: randomFrom(seed),
    broadcast: (m) => sent.push(structuredClone(m)), sendTo: (id, m) => direct.push([id, structuredClone(m)]),
    finish: (s) => { standings = s; },
  });
  const m = {
    game, list, sent, direct,
    get standings() { return standings; },
    until(condition) { for (let i = 0; i < 20000 && !condition() && !standings; i++) game.step(); },
    /** Play the running task: the given people win it, all others fail. */
    round(winners) {
      const { n, id, p, play } = game;
      m.until(() => game.clock >= 0);
      const plans = new Map(list.filter((x) => !x.bot).map((x) => {
        if (winners.includes(x.id)) return [x.id, (SOLVE[id] ?? pick)(p, play)];
        return [x.id, id === 'hands-off' ? [[1, 700]] : []];
      }));
      while (game.phase === 'play' && game.n === n) {
        for (const [who, plan] of plans) while (plan.length && plan[0][1] <= game.clock) { const [v, at] = plan.shift(); game.onInput(who, { n, v, at }); }
        game.step();
      }
      m.until(() => game.n !== n);
    },
  };
  return m;
}
const livesOf = (m) => [...m.game.seats.values()].map((s) => s.lives);

test('who fails loses a life, the last one standing wins', () => {
  const m = match({ people: 3, options: { lives: 1 } });
  m.round([1, 2]);
  assert.deepEqual(livesOf(m), [1, 1, 0]);
  m.round([1]);
  assert.deepEqual(m.standings.map((s) => s.id), [1, 2, 3]);
  assert.ok(m.standings[0].score > m.standings[1].score && m.standings[1].score > m.standings[2].score);
});

test('if nobody manages a task no lives are lost, but not for ever', () => {
  const m = match({ people: 2 });
  m.round([]);
  assert.deepEqual(livesOf(m), [3, 3]);
  m.round([]);
  m.round([]);
  assert.equal(m.standings[0].score, m.standings[1].score);
});

test('four in a row bring somebody back, once', () => {
  const m = match({ people: 3, options: { lives: 1 } });
  m.round([1, 2]);
  for (let i = 0; i < 4; i++) { assert.equal(livesOf(m)[2], 0); m.round([1, 2, 3]); }
  assert.deepEqual(livesOf(m), [1, 1, 1]);
  m.round([1, 2]);
  for (let i = 0; i < 6; i++) m.round([1, 2, 3]);
  assert.deepEqual(livesOf(m), [1, 1, 0]);
});

test('alone, the match goes on until the lives are gone', () => {
  const m = match({ people: 1 });
  m.round([1]);
  m.round([]);
  m.round([]);
  assert.equal(m.standings, null);
  m.round([]);
  assert.deepEqual(m.standings, [{ id: 1, score: 3 }]);
});

test('actions of another task, nonsense and early ones are ignored', () => {
  const m = match();
  const { game } = m;
  const attempt = game.seats.get(1).attempt;
  game.onInput(1, { n: 1, v: 1, at: 100 }); // the task has only been announced
  m.until(() => game.clock >= 1000);
  for (const input of [{}, { n: 2, v: 1, at: 1000 }, { n: 1, v: '1', at: 1000 }, { n: 1, v: 1, at: NaN }, { n: 1, v: 1e9, at: 1000 }]) game.onInput(1, input);
  game.onInput(77, { n: 1, v: 1, at: 1000 });
  assert.equal(game.seats.get(1).log.length, 0);
  assert.equal(attempt.outcome, null);
  game.onInput(1, { n: 1, v: 1, at: 1e9 }); // a clock that is wrong is not believed
  assert.ok(game.seats.get(1).log[0][1] <= 1250);
});

test('a late arrival is out but can play, a reload brings the running task back', () => {
  const m = match({ people: 2 });
  m.list.push({ id: 3, name: 'Late', color: 2, bot: false });
  m.until(() => m.game.clock >= 1500);
  m.game.onPlayerConnected(3);
  assert.equal(m.direct.at(-1)[1].k, 'task');
  assert.equal(m.direct.at(-1)[1].clock, 1500);
  m.round([1, 2]);
  assert.deepEqual(livesOf(m), [3, 3, 0]);
  m.game.onPlayerRemoved(2);
  m.game.onScreenConnected('screen-1');
  m.until(() => m.game.n > 3);
});

test('with 20 bots a match ends after a few minutes with everybody ranked, and stays small on the line', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const m = match({ people: 0, bots: 20, seed });
    let steps = 0;
    while (!m.standings) { m.game.step(); steps++; assert.ok(steps < 20 * 60 * 8, 'it ends'); }
    assert.equal(m.standings.length, 20);
    assert.equal(new Set(m.standings.map((s) => s.id)).size, 20);
    assert.ok(m.sent.every((message) => JSON.stringify(message).length < 2000));
  }
});

test('options are cleaned', () => {
  assert.deepEqual(FlusterFive.cleanOptions({ lives: 99, pace: 'toString' }), { lives: 3, pace: 'Normal' });
  assert.deepEqual(FlusterFive.cleanOptions({ lives: 5, pace: 'Frantic' }), { lives: 5, pace: 'Frantic' });
});
