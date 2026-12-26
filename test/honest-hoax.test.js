import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOLED_POINTS, HonestHoax, TRUTH_POINTS } from '../src/games/honest-hoax/game.js';
import { questions } from '../src/games/honest-hoax/questions.js';
import { isTrue, keyOf, tidy } from '../src/games/honest-hoax/text.js';

// A match with a record of every message each player and one screen received.
function match(count, { bots = [], ...options } = {}) {
  const m = { here: Array.from({ length: count }, (_, i) => i + 1), inbox: new Map(), standings: null };
  const deliver = (id, message) => {
    if (!m.inbox.has(id)) m.inbox.set(id, []);
    m.inbox.get(id).push(structuredClone(message));
  };
  m.game = new HonestHoax({
    players: () => m.here.map((id) => ({ id, name: `P${id}`, color: id, bot: bots.includes(id) })),
    isHost: (id) => id === 1,
    options: { ...HonestHoax.defaults, ...options },
    broadcast: (message) => [...m.here, 'screen'].forEach((id) => deliver(id, message)),
    sendTo: deliver,
    finish: (standings) => { m.standings = standings; },
  });
  m.until = (phase) => { for (let i = 0; i < 5000 && m.game.phase !== phase && !m.standings; i++) m.game.step(); };
  m.last = (id, k) => m.inbox.get(id).findLast((x) => x.k === k);
  m.at = (text) => m.game.list.findIndex((entry) => entry.text === text);
  m.bluff = (id, bluff) => m.game.onInput(id, { bluff });
  m.vote = (id, text) => m.game.onInput(id, { vote: m.at(text) });
  return m;
}

test('every question is complete, and its false answers are false', () => {
  assert.ok(questions.length >= 50);
  assert.equal(new Set(questions.map((q) => q.q)).size, questions.length);
  for (const q of questions) {
    assert.equal(tidy(q.a), q.a, 'written like a bluff');
    assert.match(q.src, /^https:\/\//);
    assert.ok(q.fact && q.q.endsWith('?'), q.q);
    assert.equal(new Set(q.fakes.map(keyOf)).size, 6, q.q);
    for (const fake of q.fakes) {
      assert.equal(tidy(fake), fake);
      assert.ok(!isTrue(fake, q), `${fake} for ${q.q}`);
    }
    for (const same of q.also) assert.ok(isTrue(same, q), same);
  }
});

test('bluffs are written the way the truth is', () => {
  assert.equal(tidy('  the  frozen peas. '), 'Frozen peas');
  assert.equal(tidy('"A GOLDEN SPOON!"'), 'Golden spoon');
  assert.equal(tidy('USA'), 'USA');
  assert.equal(tidy('čevapi'), 'Čevapi');
  assert.equal(tidy(' ?!. '), '');
  assert.equal(tidy('a'), 'A');
  assert.equal([...tidy('x'.repeat(99))].length, 40);
  assert.equal(keyOf('the Wet-Sponges'), keyOf('wet sponge'));
});

test('neither the truth nor an author leaves the server before the reveal', () => {
  const m = match(4);
  m.game.onScreenConnected('screen');
  const { a, fact } = m.game.question;
  m.bluff(1, 'purple nonsense');
  m.bluff(2, `the ${a}`);
  assert.equal(m.last(2, 'note').note, 'true');
  assert.deepEqual(m.game.bluffs.get(2), undefined);
  m.bluff(2, 'green nonsense');
  m.game.step();
  for (const id of [1, 3, 4, 'screen']) {
    const seen = JSON.stringify(m.inbox.get(id).map((x) => ({ ...x, q: '' })));
    assert.ok(!seen.includes(a) && !seen.includes('Green'), 'while writing');
  }
  m.until('vote');
  m.vote(3, 'Purple nonsense');
  m.game.onPlayerConnected(4);
  m.game.onScreenConnected('screen');
  m.game.step();
  for (const id of [1, 2, 3, 4, 'screen']) {
    for (const message of m.inbox.get(id)) {
      assert.ok(!JSON.stringify(message).includes(fact));
      for (const key of ['truth', 'by', 'found', 'shown', 'gained', 'beat', 'fact', 'house']) assert.ok(!(key in message), key);
      if (message.list) assert.ok(message.list.every((entry) => typeof entry === 'string'));
    }
  }
  assert.equal(m.last('screen', 'own'), undefined);
  assert.equal(m.last(1, 'own').mine, m.at('Purple nonsense'));
  assert.equal(m.last(4, 'own').mine, null);
  // While false answers are shown one by one, the truth still stays secret.
  m.until('reveal');
  assert.deepEqual(m.last('screen', 'state').shown, [{ i: m.at('Purple nonsense'), by: [1], house: false, fooled: [3] }]);
  assert.equal(m.last('screen', 'state').truth, undefined);
  m.until('truth');
  assert.equal(m.last('screen', 'state').truth, m.at(a));
  assert.equal(m.last('screen', 'state').shown.length, m.game.list.length - 1);
});

test('points for finding the truth and for every person fooled', () => {
  const m = match(4);
  m.bluff(1, 'purple nonsense');
  m.bluff(2, 'The purple nonsense!'); // the same idea is shared
  m.bluff(3, 'green nonsense');
  m.until('vote');
  assert.equal(m.game.list.length, 5, 'filled up with bluffs of the game');
  m.vote(1, 'Purple nonsense'); // the own one: ignored
  assert.equal(m.game.votes.has(1), false);
  m.vote(1, m.game.question.a);
  m.vote(2, 'Green nonsense');
  m.vote(3, 'Green nonsense'); // ignored
  m.vote(3, 'Purple nonsense');
  m.vote(4, 'Green nonsense');
  m.vote(4, 'Purple nonsense'); // changed
  m.game.onInput(4, { vote: 99 });
  m.game.onInput(4, { vote: -1 });
  assert.ok(m.last(4, 'state').ms > 3000);
  m.game.step();
  assert.ok(m.last(4, 'state').ms <= 3000, 'everybody is done');
  m.until('truth');
  assert.deepEqual(Object.fromEntries(m.game.scores), {
    1: TRUTH_POINTS + 2 * FOOLED_POINTS, 2: 2 * FOOLED_POINTS, 3: FOOLED_POINTS, 4: 0,
  });
});

test('nobody can probe for the truth without end', () => {
  const m = match(2);
  for (let i = 0; i < 9; i++) m.bluff(1, `nonsense ${i}`);
  assert.equal(m.last(1, 'note').note, 'tries');
  assert.equal(m.game.bluffs.get(1), 'Nonsense 7');
});

test('odd input changes nothing', () => {
  const m = match(2);
  for (const input of [{ bluff: 7 }, { bluff: '   ' }, { vote: 0 }, { vote: 'a' }, { next: true }, {}]) m.game.onInput(1, input);
  assert.equal(m.game.bluffs.size, 0);
  m.until('vote');
  for (const vote of [1.5, null, '0', 1e9]) m.game.onInput(1, { vote });
  m.bluff(1, 'too late');
  assert.equal(m.game.votes.size, 0);
  assert.ok(m.game.list.length >= 5);
});

test('only the host pauses and skips ahead', () => {
  const m = match(3);
  m.game.onInput(2, { pause: true });
  assert.equal(m.game.paused, false);
  m.game.onInput(1, { pause: true });
  const left = m.game.msLeft;
  m.game.step();
  m.bluff(2, 'quick one');
  assert.equal(m.game.msLeft, left);
  assert.equal(m.game.bluffs.size, 0);
  m.game.onInput(1, { pause: false });
  m.until('truth');
  m.game.onInput(2, { next: true });
  assert.equal(m.game.phase, 'truth');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'board');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'write');
});

test('people come and go', () => {
  const m = match(3);
  m.bluff(2, 'purple nonsense');
  m.until('vote');
  m.vote(3, 'Purple nonsense');
  m.here = [1, 3, 4];
  m.game.onPlayerRemoved(2);
  m.game.onPlayerConnected(4);
  assert.equal(m.last(4, 'state').phase, 'vote');
  m.vote(4, 'Purple nonsense');
  m.until('truth');
  assert.deepEqual([...m.game.scores.keys()], [1, 3, 4]);
  assert.deepEqual(m.last(1, 'state').gained, {});
});

test('twenty people, most of them bots, play a whole match', () => {
  const bots = Array.from({ length: 19 }, (_, i) => i + 2);
  const m = match(20, { bots, rounds: 4 });
  const asked = new Set();
  let longest = 0;
  for (let i = 0; i < 20_000 && !m.standings; i++) {
    m.game.step();
    asked.add(m.game.question);
    longest = Math.max(longest, JSON.stringify(m.last(1, 'state')).length);
  }
  assert.equal(asked.size, 4);
  assert.equal(m.standings.length, 20);
  assert.ok(m.standings[0].score > 0);
  assert.ok(m.standings.every((s, i, all) => !i || all[i - 1].score >= s.score));
  assert.ok(longest < 4000, `${longest} bytes`);
});

test('options are checked', () => {
  assert.deepEqual(HonestHoax.cleanOptions({ rounds: 8, seconds: 1 }), { rounds: 8, seconds: 60 });
  assert.deepEqual(HonestHoax.cleanOptions(null), HonestHoax.defaults);
});
