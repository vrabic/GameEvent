import test from 'node:test';
import assert from 'node:assert/strict';
import { TugTempo } from '../src/games/tug-tempo/game.js';
import { makeCrews } from '../src/games/tug-tempo/crews.js';
import { Judge, gradeOf, makeChart } from '../public/games/tug-tempo/rules.js';
import { RoomRegistry } from '../src/platform/registry.js';
import { Session } from '../src/platform/session.js';

function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const person = (id, place, bot = false) => ({ id, name: `P${id}`, color: id, bot, teams: place === undefined ? {} : { place } });

// A room stand-in. play(id => { error, delay } | null) taps every note for everybody.
function match(players, { options = {}, teams = null } = {}) {
  const room = { players, sent: [], direct: [], result: null };
  room.game = new TugTempo({
    players: () => room.players,
    contests: () => (teams ? [{ id: 'place', teams }] : []),
    options: { ...TugTempo.defaults, rounds: 1, ...options },
    broadcast: (m) => room.sent.push(structuredClone(m)),
    sendTo: (id, m) => room.direct.push([id, m]),
    finish: (standings) => { room.result = standings; },
    random: seeded(),
    now: () => 0,
  });
  const { game } = room;
  room.play = (how, until = () => room.result) => {
    const mail = [];
    let told = 0;
    for (let i = 0; i < 20_000 && !until(); i++) {
      const time = game.time - game.zero;
      const { notes } = game.chart;
      if (game.phase === 'pull') {
        if (told > 0 && notes[0].t > time) told = 0;
        for (; told < notes.length && notes[told].t <= time; told++) {
          for (const p of room.players) {
            const { error = null, delay = 0 } = how(p.id, told) ?? {};
            mail.push({ at: game.time + delay, id: p.id, input: { k: 'hit', r: game.round, n: told, e: error } });
          }
        }
      }
      for (const m of mail.splice(0)) if (m.at <= game.time) game.onInput(m.id, m.input); else mail.push(m);
      game.step();
    }
  };
  room.last = (k) => room.sent.findLast((m) => m.k === k);
  return room;
}

test('the notes of a round are the same everywhere and can be tapped', () => {
  for (const bpm of [84, 100, 116]) {
    for (let seed = 0; seed < 50; seed++) {
      const chart = makeChart({ seed, bpm, warmup: 2 });
      assert.deepEqual(chart, makeChart({ seed, bpm, warmup: 2 }));
      chart.notes.forEach((note, i) => { if (i) assert.ok(note.t - chart.notes[i - 1].t >= 200); });
      assert.ok(chart.end > 35_000 && chart.end < 65_000);
    }
  }
});

test('taps are graded by their distance to the beat', () => {
  assert.deepEqual([0, -40, 60, 110, 111, null].map(gradeOf), [3, 3, 2, 1, 0, 0]);
  const notes = [0, 600, 1200].map((t) => ({ t, kind: 1 }));
  const judge = new Judge(notes);
  assert.equal(judge.tap(10).grade, 3);
  assert.deepEqual(judge.expire(800), [1]);
  assert.equal(judge.tap(1100).grade, 1);
});

test('hammering away earns nothing', () => {
  const { notes } = makeChart({ seed: 3, bpm: 100, warmup: 2 });
  const judge = new Judge(notes);
  let hits = 0;
  for (let t = -200; t < notes.at(-1).t; t += 90) {
    judge.expire(t);
    if (judge.tap(t)?.grade) hits++;
  }
  assert.ok(hits / notes.length < 0.25, `${hits} of ${notes.length}`);
});

test('a steady delay of the headphones is learned and taken off', () => {
  const notes = Array.from({ length: 30 }, (_, i) => ({ t: i * 600, kind: 1 }));
  const judge = new Judge(notes);
  const grades = notes.map((note) => judge.tap(note.t + 120)?.grade);
  assert.equal(grades[0], 0);
  assert.ok(grades.slice(5).every((g) => g === 3));
});

test('a slow connection pulls as hard as a fast one', () => {
  const room = match([person(1, 0), person(2, 1)], { teams: ['North', 'South'] });
  room.play((id) => ({ error: 20, delay: id === 1 ? 0 : 700 }), () => room.game.phase !== 'pull');
  assert.deepEqual(room.last('sync').crews.map((c) => c.at), [0, 0]);
});

test('the size of a crew does not matter, only how well its people tap', () => {
  const people = [person(1, 0), ...[2, 3, 4, 5, 6].map((id) => person(id, 1))];
  const even = match(people, { teams: ['North', 'South'] });
  even.play(() => ({ error: 60 }));
  assert.deepEqual(even.result.map((r) => r.score), [0, 0, 0, 0, 0, 0]);
  const better = match(people, { teams: ['North', 'South'] });
  better.play((id) => ({ error: id === 1 ? 10 : 60 }));
  assert.deepEqual(better.result.filter((r) => r.score).map((r) => r.id), [1]);
});

test('whoever stops tapping or drops out no longer slows the crew down', () => {
  const room = match([1, 2, 3].map((id) => person(id, id === 3 ? 1 : 0)), { teams: ['North', 'South'] });
  room.play((id) => (id === 2 ? null : { error: 0 }), () => room.last('n')?.n === 16); // 8 of them warm-up
  assert.deepEqual(room.last('n').f, [100, 100]);
  assert.equal(room.last('n').g, '3-3');
  room.players = room.players.filter((p) => p.id !== 1);
  room.play(() => ({ error: 0 }), () => room.last('n').n === 20);
  assert.deepEqual(room.last('n').f, [100, 100]);
});

test('points count the crews left behind, over all rounds', () => {
  const room = match([1, 2, 3].map((id) => person(id, id - 1)), { teams: ['A', 'B', 'C'], options: { rounds: 3 } });
  room.play((id) => ({ error: id * 30 }));
  assert.deepEqual(room.result, [{ id: 1, score: 6 }, { id: 2, score: 3 }, { id: 3, score: 0 }]);
});

test('nonsense and answers for other notes are ignored', () => {
  const room = match([person(1), person(2)]);
  const { game } = room;
  while (game.time < game.zero) game.step();
  for (const input of [{}, { k: 'hit' }, { k: 'hit', r: 1, n: -1, e: 0 }, { k: 'hit', r: 1, n: 1.5, e: 0 }, { k: 'hit', r: 2, n: 0, e: 0 },
    { k: 'hit', r: 1, n: 60, e: 0 }, { k: 'hit', r: 1, n: 9999, e: 0 }, { k: 'ping', c: 'x' }]) game.onInput(1, input);
  game.onInput(99, { k: 'hit', r: 1, n: 0, e: 0 });
  assert.equal(game.people[0].reports.size, 0);
  assert.equal(room.direct.length, 0);
  game.onInput(1, { k: 'hit', r: 1, n: 0, e: 'x' });
  game.onInput(1, { k: 'hit', r: 1, n: 0, e: 0 });
  assert.equal(game.people[0].reports.get(0), 0, 'the first answer stands');
  game.onInput(1, { k: 'ping', c: 5 });
  assert.deepEqual(room.direct, [[1, { k: 'pong', c: 5, at: game.time }]]);
  assert.deepEqual(TugTempo.cleanOptions({ rounds: 99, tempo: 'toString', crews: '2' }), TugTempo.defaults);
  assert.deepEqual(TugTempo.cleanOptions(null), TugTempo.defaults);
});

test('late joiners go to their location, big screens get everything', () => {
  const room = match([person(1, 0), person(2, 2)], { teams: ['A', 'B', 'C'] });
  assert.deepEqual(room.last('sync').crews.map((c) => c.name), ['A', 'C'], 'nobody from B is here');
  room.players.push(person(3, 2), person(4, 1));
  room.game.onPlayerConnected(3);
  room.game.onPlayerConnected(4);
  assert.deepEqual(room.last('sync').people, [[1, 0], [2, 1], [3, 1], [4, 0]]);
  room.game.onScreenConnected('screen-1');
  assert.equal(room.direct.at(-1)[0], 'screen-1');
  assert.equal(room.direct.at(-1)[1].k, 'sync');
});

test('crews come from the locations, or are drawn evenly', () => {
  const locations = ['A', 'B', 'C', 'D'];
  const options = { crews: 'by location', locations };
  const bots = [11, 12, 13, 14, 15].map((id) => person(id, undefined, true));
  const withBots = makeCrews([person(1, 2), ...bots], options, seeded());
  assert.deepEqual(withBots.names, locations, 'bots stand in for the others');
  assert.equal(withBots.crewOf.get(1), 2);
  const undecided = makeCrews([person(1, 0), person(2, 0), person(3, 3), person(4)], options, seeded());
  assert.deepEqual(undecided.names, ['A', 'D']);
  assert.equal(undecided.crewOf.get(4), 1, 'to the smaller crew');
  assert.equal(makeCrews([person(1, 0), person(2, 0)], options, seeded()).names[0], 'Orange', 'one location alone cannot pull');
  const drawn = makeCrews(Array.from({ length: 11 }, (_, i) => person(i + 1)), { crews: 4 }, seeded());
  const sizes = [0, 1, 2, 3].map((c) => [...drawn.crewOf.values()].filter((v) => v === c).length);
  assert.deepEqual(sizes, [3, 3, 3, 2]);
});

test('the room tells the game the public teams only', () => {
  const registry = new RoomRegistry();
  const got = [];
  const ana = new Session(registry, (m) => got.push(m));
  ana.receive({ t: 'create', name: 'Ana' });
  const { code } = got.find((m) => m.t === 'joined');
  const ben = new Session(registry, () => {});
  ben.receive({ t: 'join', code, name: 'Ben' });
  ana.receive({ t: 'contest', contest: 'place', on: true, teams: ['North', 'South'] });
  ana.receive({ t: 'contest', contest: 'gender', on: true });
  ana.receive({ t: 'team', contest: 'place', team: 1 });
  ana.receive({ t: 'team', contest: 'gender', team: 0 });
  ben.receive({ t: 'team', contest: 'place', team: 0 });
  ana.receive({ t: 'pick', game: 'tug-tempo' });
  ana.receive({ t: 'start' });
  const { game } = registry.find(code);
  assert.deepEqual(game.present().map((p) => p.teams), [{ place: 1 }, { place: 0 }]);
  assert.deepEqual(game.crews.map((c) => c.name), ['North', 'South']);
  assert.ok(!JSON.stringify(got.filter((m) => m.t === 'game')).includes('Women'));
  registry.find(code).close();
});
