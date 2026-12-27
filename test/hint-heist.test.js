import test from 'node:test';
import assert from 'node:assert/strict';
import { HintHeist, MAX_ROUNDS } from '../src/games/hint-heist/game.js';
import { planHint } from '../src/games/hint-heist/bots.js';
import { ideasOf, words } from '../src/games/hint-heist/words.js';
import { ALARM, BOXES, EMPTY, LOOT, WIN_BONUS, planOf, problemWith } from '../public/games/hint-heist/rules.js';

// A match with a record of every message each player and one screen received.
function match(count, { bots = [], places, contests = [], ...options } = {}) {
  const m = { here: Array.from({ length: count }, (_, i) => i + 1), inbox: new Map(), standings: null, clock: 0 };
  const deliver = (id, message) => {
    if (!m.inbox.has(id)) m.inbox.set(id, []);
    m.inbox.get(id).push(structuredClone(message));
  };
  const game = m.game = new HintHeist({
    players: () => m.here.map((id) => ({ id, name: `P${id}`, bot: bots.includes(id), teams: places ? { place: places[id - 1] } : {} })),
    isHost: (id) => id === 1,
    contests: () => contests,
    options: { ...HintHeist.defaults, ...options },
    broadcast: (message) => [...m.here, 'screen'].forEach((id) => deliver(id, message)),
    sendTo: deliver,
    finish: (standings) => { m.standings = standings; },
    now: () => (m.clock += 1000),
  });
  m.until = (phase) => { for (let i = 0; i < 9000 && game.phase !== phase && !m.standings; i++) game.step(); };
  m.last = (id, k) => m.inbox.get(id)?.findLast((x) => x.k === k);
  m.crew = (i) => m.last('screen', 'state').crews[i];
  m.pickers = (i) => m.crew(i).ids.filter((id) => id !== game.crews[i].planner);
  m.closed = (kind) => game.boxes.flatMap((box, i) => (box.kind === kind && !box.open ? [i] : []));
  m.hint = (i, meant, hint = 'zzz') => game.onInput(game.crews[i].planner, { hint, meant });
  m.pickAll = (i, boxes) => { for (const id of m.pickers(i)) for (const pick of boxes) game.onInput(id, { pick }); };
  // One round in which each crew hears a hint for some boxes and picks others.
  m.play = (picks) => {
    m.until('hint');
    picks.forEach((boxes, i) => m.hint(i, m.closed(i).slice(0, Math.max(1, boxes.length))));
    m.until('guess');
    picks.forEach((boxes, i) => m.pickAll(i, boxes));
    m.until('open');
    while (game.phase === 'open') game.step();
  };
  return m;
}

test('the word list fits on the boxes and lasts for several vaults', () => {
  assert.ok(words.length >= BOXES * 8);
  for (const word of words) assert.match(word, /^[A-Z][a-z]{1,8}$/);
  for (const [word, ideas] of ideasOf) assert.equal(new Set(ideas).size, ideas.length, word);
});

test('a hint is one word that is not on a box', () => {
  const on = ['Sun', 'Ice', 'Castle', 'Fire'];
  for (const good of ['holiday', 'Čevapi', "rock'n'roll", 'ski-lift', 'justice']) assert.equal(problemWith(good, on), null, good);
  for (const bad of ['', '  ', 'two words', 'B4', '7', 'sun', 'SUNS', 'sunshine', 'castles', 'campfire', 'x'.repeat(21), '-']) assert.ok(problemWith(bad, on), bad);
});

test('the crew opens what most of it picked, and lone picks do not count in a big crew', () => {
  assert.deepEqual(planOf([[1, 2], [2, 3], [2, 1]], 2), [2, 1]);
  assert.deepEqual(planOf([[5]], 1), [5]);
  assert.deepEqual(planOf([...Array(8).fill([4]), [9]], 3), [4]);
  assert.deepEqual(planOf([[], []], 3), []);
});

test('every vault has equal loot, one alarm, and new words', () => {
  const m = match(6, { vaults: 2 });
  const first = m.game.boxes.map((box) => box.word);
  const count = (kind) => m.game.boxes.filter((box) => box.kind === kind).length;
  assert.deepEqual([count(0), count(1), count(EMPTY), count(ALARM)], [LOOT, LOOT, BOXES - 2 * LOOT - 1, 1]);
  m.play([[], [m.closed(ALARM)[0]]]);
  m.until('intro');
  assert.equal(new Set([...first, ...m.game.boxes.map((box) => box.word)]).size, 2 * BOXES);
});

test('only planners get the plan; picks, chat and meant boxes stay in the crew', () => {
  const m = match(10);
  m.until('hint');
  const planners = m.game.crews.map((crew) => crew.planner);
  const meant = m.closed(0).slice(0, 3);
  m.hint(0, meant, 'secretword');
  const [a, b] = m.pickers(0);
  m.game.onInput(a, { say: 'quiet talk' });
  m.game.onInput(b, { warn: 5 });
  m.game.step();
  // Until both hints are in, not even the hint itself is known.
  for (const [id, inbox] of m.inbox) if (id !== planners[0]) assert.ok(!JSON.stringify(inbox).includes('secretword'), String(id));
  m.hint(1, m.closed(1).slice(0, 1));
  m.until('guess');
  m.game.onInput(a, { pick: meant[0] });
  m.game.step();
  for (const [id, inbox] of m.inbox) {
    const mine = m.crew(0).ids.includes(id);
    if (!planners.includes(id)) assert.ok(!inbox.some((x) => x.k === 'plan'), `plan for ${id}`);
    assert.equal(inbox.some((x) => x.k === 'chat' && x.lines.some((l) => l.text === 'quiet talk')), mine);
    assert.ok(!inbox.some((x) => x.k === 'crew' && x.crew !== (mine ? 0 : 1)));
    for (const state of inbox.filter((x) => x.k === 'state')) {
      assert.ok(state.boxes.every((box) => box.open || !('kind' in box)));
      assert.ok(!JSON.stringify(state).includes('meant'));
    }
  }
  assert.ok(!m.inbox.get('screen').some((x) => x.k !== 'state'));
  m.game.onPlayerConnected(a);
  m.game.onScreenConnected('screen');
  assert.ok(!m.last(a, 'plan') && !m.last('screen', 'plan'));
  assert.equal(m.last('screen', 'state').log[0].word, 'secretword');
});

test('whoever knows the plan can neither pick, nor warn, nor chat', () => {
  const m = match(6);
  m.until('hint');
  const planner = m.game.crews[0].planner;
  m.hint(0, [m.closed(0)[0]]);
  m.hint(1, [m.closed(1)[0]]);
  m.until('guess');
  for (const input of [{ pick: 1 }, { warn: 1 }, { say: 'it is number one' }, { done: true }]) m.game.onInput(planner, input);
  const crew = m.game.crews[0];
  assert.deepEqual([crew.picks.size, crew.warnings.size, crew.chat.length, crew.done.size], [0, 0, 0, 0]);
});

test('hints are checked on the server', () => {
  const m = match(4);
  m.until('hint');
  const { planner } = m.game.crews[0];
  const own = m.closed(0);
  for (const meant of [[], [m.closed(1)[0]], [m.closed(ALARM)[0]], [99], own.slice(0, 6), 'x', null]) m.game.onInput(planner, { hint: 'zzz', meant });
  m.game.onInput(m.pickers(0)[0], { hint: 'zzz', meant: own.slice(0, 1) });
  m.game.onInput(planner, { hint: m.game.boxes[3].word, meant: own.slice(0, 1) });
  assert.equal(m.game.crews[0].hint, null);
  assert.match(m.last(planner, 'note').note, /Too close/);
  m.game.onInput(planner, { hint: 'zzz', meant: [own[0], own[0], own[1]] });
  assert.deepEqual(m.game.crews[0].hint.meant, own.slice(0, 2));
});

test('people pick as many boxes as the hint is for; one more replaces the oldest', () => {
  const m = match(4);
  m.until('hint');
  m.hint(0, m.closed(0).slice(0, 2));
  m.hint(1, m.closed(1).slice(0, 1));
  m.until('guess');
  const [id] = m.pickers(0);
  for (const pick of [1, 2, 3, -1, 24, 1.5, 'x']) m.game.onInput(id, { pick });
  assert.deepEqual(m.game.crews[0].picks.get(id), [2, 3]);
  m.game.onInput(id, { pick: 2 });
  assert.deepEqual(m.game.crews[0].picks.get(id), [3]);
});

test('a mistake ends the turn, and loot counts for its owner', () => {
  const m = match(8);
  m.until('hint');
  const [coin, coin2, coin3] = m.closed(0);
  const [gem, gem2] = m.closed(1);
  m.hint(0, [coin, coin2, coin3]);
  m.hint(1, [gem2]);
  m.until('guess');
  m.pickAll(0, [coin, gem, coin2]);
  // coin has three votes, gem two, coin2 one
  const [a, b] = m.pickers(0);
  m.game.onInput(a, { pick: coin2 });
  m.game.onInput(b, { pick: coin2 });
  m.game.onInput(a, { pick: gem });
  m.until('hint');
  while (m.game.phase !== 'hint' || m.game.round === 1) m.game.step();
  assert.deepEqual([coin, gem, coin2].map((i) => m.game.boxes[i].open), [true, true, false]);
  assert.deepEqual([m.crew(0).score, m.crew(1).score], [1, 1]);
});

test('the alarm ends the vault for the crew that opened it', () => {
  const m = match(6, { vaults: 1 });
  m.play([[], [m.closed(ALARM)[0]]]);
  const { result, boxes, log } = m.last('screen', 'state');
  assert.deepEqual([result.why, result.winners, result.by], ['alarm', [0], 1]);
  assert.ok(boxes.every((box) => 'kind' in box) && log[0].meant);
  while (!m.standings) m.game.step();
  assert.equal(m.standings.length, 6);
  assert.deepEqual([...new Set(m.standings.map((s) => s.score))], [WIN_BONUS, 0]);
});

test('the first crew with all its loot wins the vault', () => {
  const m = match(6, { vaults: 1 });
  while (m.game.phase !== 'over') m.play([m.closed(0).slice(0, 4), m.closed(1).slice(0, 1)]);
  assert.deepEqual(m.game.result.winners, [0]);
  assert.equal(m.crew(0).score, LOOT + WIN_BONUS);
  assert.equal(m.crew(1).score, 2);
});

test('both crews finishing in the same round share the win', () => {
  const m = match(6, { vaults: 1 });
  while (m.game.phase !== 'over') m.play([m.closed(0).slice(0, 4), m.closed(1).slice(0, 4)]);
  assert.deepEqual(m.game.result.winners, [0, 1]);
});

test('a vault ends by itself when nobody does anything', () => {
  const m = match(4, { vaults: 1 });
  m.until('over');
  assert.equal(m.game.round, MAX_ROUNDS);
  assert.deepEqual([m.game.result.why, m.game.result.winners], ['time', []]);
  while (!m.standings) m.game.step();
});

test('the planner changes with every vault, and the job can be passed on before it starts', () => {
  const m = match(8, { vaults: 2 });
  const { planner } = m.game.crews[0];
  const other = m.pickers(0)[0];
  m.game.onInput(other, { plan: true });
  assert.equal(m.game.crews[0].planner, planner);
  m.game.onInput(planner, { plan: false });
  assert.notEqual(m.game.crews[0].planner, planner);
  m.game.onInput(planner, { plan: true });
  assert.equal(m.game.crews[0].planner, planner);
  m.until('hint');
  m.game.onInput(planner, { plan: false });
  assert.equal(m.game.crews[0].planner, planner);
  m.play([[m.closed(ALARM)[0]], []]);
  m.until('intro');
  assert.notEqual(m.game.crews[0].planner, planner);
});

test('a single person among bots picks in the first vault and plans in the second', () => {
  const m = match(8, { bots: [2, 3, 4, 5, 6, 7, 8], vaults: 2 });
  const { crew } = m.game.people.get(1);
  assert.notEqual(m.game.crews[crew].planner, 1);
  m.until('over');
  m.until('intro');
  assert.equal(m.game.crews[crew].planner, 1);
});

test('a planner who is gone is replaced, and does not pick after coming back', () => {
  const m = match(8);
  m.until('hint');
  const { planner } = m.game.crews[0];
  m.here = m.here.filter((id) => id !== planner);
  for (let i = 0; i < 60; i++) m.game.step();
  const next = m.game.crews[0].planner;
  assert.notEqual(next, planner);
  assert.ok(m.last(next, 'plan'));
  m.here.push(planner);
  m.game.onPlayerConnected(planner);
  assert.ok(m.last(planner, 'crew').knows.includes(planner));
  m.game.onInput(planner, { warn: 1 });
  assert.equal(m.game.crews[0].warnings.size, 0);
  m.game.onPlayerRemoved(next);
  for (let i = 0; i < 3; i++) m.game.step();
  assert.ok(![planner, next, null].includes(m.game.crews[0].planner));
});

test('late joiners get into the smaller crew and leaving ends an empty match', () => {
  const m = match(5);
  const small = m.crew(0).ids.length < m.crew(1).ids.length ? 0 : 1;
  m.here.push(6);
  m.game.onPlayerConnected(6);
  assert.ok(m.crew(small).ids.includes(6));
  assert.ok(m.last(6, 'state') && m.last(6, 'crew'));
  for (const id of [...m.crew(0).ids]) m.game.onPlayerRemoved(id);
  assert.equal(m.standings.length, 3);
});

test('crews by location keep a location together', () => {
  const contests = [{ id: 'place', teams: ['North', 'South', 'East'] }];
  const places = [0, 0, 0, 0, 1, 1, 2, 2];
  const m = match(8, { places, contests, crews: 'by location' });
  const crewOf = (id) => m.game.people.get(id).crew;
  for (const [a, b] of [[1, 4], [5, 6], [7, 8]]) assert.equal(crewOf(a), crewOf(b));
  assert.equal(m.crew(0).ids.length, 4);
  const same = match(6, { places: Array(6).fill(0), contests, crews: 'by location' });
  assert.ok(same.crew(0).ids.length >= 2 && same.crew(1).ids.length >= 2);
});

test('bots play whole matches with sensible hints', () => {
  let loot = 0;
  let alarms = 0;
  for (let n = 0; n < 30; n++) {
    const m = match(8, { bots: [1, 2, 3, 4, 5, 6, 7, 8], vaults: 1 });
    while (!m.standings) {
      m.game.step();
      if (m.game.phase !== 'over' || m.done) continue;
      m.done = true;
      loot += m.game.result.why === 'loot';
      alarms += m.game.result.why === 'alarm';
      for (const { word, meant } of m.game.log) assert.ok(meant.length <= 3 && ideasOf.get(m.game.boxes[meant[0]].word).includes(word));
    }
  }
  assert.ok(loot >= 15, `${loot} vaults won by loot, ${alarms} ended by the alarm`);
});

test('a bot finds a hint for every vault', () => {
  for (let n = 0; n < 200; n++) {
    const boxes = [...words].sort(() => Math.random() - 0.5).slice(0, BOXES).map((word, i) => ({ word, kind: i < 8 ? 0 : i < 16 ? 1 : i < 23 ? 2 : 3, open: false }));
    assert.ok(planHint(0, boxes, new Set(), Math.random));
  }
});

test('the host can pause and go on, nobody else', () => {
  const m = match(4);
  const left = m.game.msLeft;
  m.game.onInput(2, { pause: true });
  assert.equal(m.game.paused, false);
  m.game.onInput(1, { pause: true });
  m.game.step();
  assert.equal(m.game.msLeft, left);
  m.game.onInput(1, { pause: false });
  m.game.onInput(2, { next: true });
  assert.equal(m.game.phase, 'intro');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'hint');
});

test('options are checked', () => {
  assert.deepEqual(HintHeist.cleanOptions({ vaults: 99, seconds: '90', crews: null }), HintHeist.defaults);
  assert.deepEqual(HintHeist.cleanOptions({ vaults: 1, seconds: 60, crews: 'by location' }), { vaults: 1, seconds: 60, crews: 'by location' });
  assert.deepEqual(HintHeist.cleanOptions(undefined), HintHeist.defaults);
});
