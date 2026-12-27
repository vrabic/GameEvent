import test from 'node:test';
import assert from 'node:assert/strict';
import { fits, fold, tidy } from '../public/games/initial-panic/letters.js';
import { fixed, rotating } from '../src/games/initial-panic/categories.js';
import { InitialPanic, POINTS, needed } from '../src/games/initial-panic/game.js';
import { isMapped, keyOf, wordsFor } from '../src/games/initial-panic/known.js';

// A match with a record of every message each player and one screen received.
// The letter is always S unless given.
function match(count, { bots = [], letter = 'S', ...options } = {}) {
  const m = { here: Array.from({ length: count }, (_, i) => i + 1), inbox: new Map(), standings: null };
  const deliver = (id, message) => {
    if (!m.inbox.has(id)) m.inbox.set(id, []);
    m.inbox.get(id).push(structuredClone(message));
  };
  m.game = new InitialPanic({
    players: () => m.here.map((id) => ({ id, name: `P${id}`, color: id, bot: bots.includes(id) })),
    isHost: (id) => id === 1,
    options: { ...InitialPanic.defaults, ...options },
    broadcast: (message) => [...m.here, 'screen'].forEach((id) => deliver(id, message)),
    sendTo: deliver,
    finish: (standings) => { m.standings = standings; },
  });
  if (letter) m.game.letter = letter;
  m.until = (phase) => { for (let i = 0; i < 5000 && m.game.phase !== phase && !m.standings; i++) m.game.step(); };
  m.last = (id, k) => m.inbox.get(id).findLast((x) => x.k === k);
  m.write = (id, ...texts) => texts.forEach((text, i) => m.game.onInput(id, { round: m.game.round, i, text }));
  m.at = (text) => m.game.list.findIndex((entry) => entry.texts.includes(text));
  m.object = (id, text, no = true) => m.game.onInput(id, { round: m.game.round, category: m.game.category, i: m.at(text), no });
  m.ready = (id) => m.game.onInput(id, { round: m.game.round, category: m.game.category, ready: true });
  return m;
}

test('letters count in every language', () => {
  for (const [text, letter] of [['Šibenik', 'S'], ['Österreich', 'O'], ['Đakovo', 'D'], ['Čapljina', 'C'], ['Žepče', 'Z'], ['Łódź', 'L'],
    ['Сарајево', 'S'], ['Љубљана', 'L'], ['The Hague', 'H'], ['The Hague', 'T'], ['die Donau', 'D'], ['der Rhein', 'R'], ["L'Aquila", 'A'], ['  "ulm"', 'U']]) {
    assert.ok(fits(text, letter), `${text} for ${letter}`);
  }
  for (const [text, letter] of [['Graz', 'S'], ['S', 'S'], ['S1', 'S'], ['', 'S'], ['  ', 'S'], ['New York', 'Y'], ['Theo', 'O']]) {
    assert.ok(!fits(text, letter), `${text} for ${letter}`);
  }
  assert.ok(fits('Taylor Swift', 'S', true));
  assert.equal(fold('Straße in Çeşme'), 'strasse in cesme');
  assert.equal(tidy('  čevapi \u202e u\u0000 somunu. '), 'Čevapi u somunu');
  assert.equal([...tidy('x'.repeat(99))].length, 40);
});

test('the same thing in two languages is one answer', () => {
  for (const [id, ...names] of [['country', 'Deutschland', 'deutschland'], ['country', 'Slovenia', 'Slowenien', 'Slovenija'], ['country', 'Bosnia', 'Bosnien und Herzegowina', 'BiH', 'Bosna i Hercegovina'],
    ['country', 'USA', 'United States', 'the US'], ['country', 'Turkey', 'Türkei', 'Turska'], ['city', 'Munich', 'München', 'Muenchen', 'Minhen'], ['city', 'Köln', 'Koeln'], ['city', 'New York', 'new york'],
    ['river', 'Danube', 'Donau', 'die Donau', 'Dunav', 'Дунав'], ['city', 'Đakovo', 'Djakovo'], ['job', 'Policeman', 'Police officer'], ['food', 'Noodle', 'noodles']]) {
    assert.equal(new Set(names.map((name) => keyOf(name, id))).size, 1, names.join(', '));
  }
  for (const [id, ...names] of [['country', 'Iran', 'Iraq'], ['country', 'Mali', 'Malta', 'Malawi'], ['country', 'Niger', 'Nigeria'], ['country', 'Congo', 'Colombia'], ['country', 'Slovakia', 'Slovenia'], ['city', 'New York', 'New Orleans']]) {
    assert.equal(new Set(names.map((name) => keyOf(name, id))).size, names.length, names.join(', '));
  }
  assert.ok(isMapped('Österreich', 'country') && isMapped('sarajevo', 'city') && isMapped('Donau', 'river'));
  assert.ok(!isMapped('Sausage', 'country') && !isMapped('Spider', 'animal'));
});

test('bots know a word for nearly every letter', () => {
  const ids = [...fixed, ...rotating].map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    const words = wordsFor(id);
    for (const word of words) assert.equal(tidy(word), word, `${id}: ${word}`);
    const known = [...'ABCDEFGHIJKLMNOPRSTUVZ'].filter((letter) => words.some((word) => fits(word, letter)));
    assert.ok(known.length >= 20, `${id}: ${known.join('')}`);
  }
});

test('nothing anybody writes leaves the server before it is judged', () => {
  const m = match(3);
  m.until('write');
  m.write(1, 'Splitville', 'Sausageland', 'Secretriver');
  m.write(2, 'Graz');
  for (let i = 0; i < 5; i++) m.game.step();
  m.game.onPlayerConnected(3);
  m.game.onScreenConnected('screen');
  for (const id of [2, 3, 'screen']) assert.doesNotMatch(JSON.stringify(m.inbox.get(id)), /Splitville|Sausageland|Secretriver|Graz/);
  assert.deepEqual(m.last('screen', 'filled').filled, { 1: 3, 2: 0 });
  m.game.onPlayerConnected(1);
  assert.deepEqual(m.last(1, 'own').answers.slice(0, 3), ['Splitville', 'Sausageland', 'Secretriver']);
  m.until('judge');
  assert.match(JSON.stringify(m.inbox.get(3)), /Splitville/);
  assert.doesNotMatch(JSON.stringify(m.inbox.get(3)), /Sausageland|Secretriver|Graz/);
});

test('points for the only, an own and a shared answer', () => {
  const m = match(4);
  m.until('write');
  m.write(1, 'Sarajevo', 'Slovenia', 'Sava');
  m.write(2, 'SARAJEVO ', 'Slowenien');
  m.write(3, 'Salzburg', 'Schweden');
  m.write(4, 'Graz', '');
  m.until('judge');
  assert.deepEqual(m.game.list.map((entry) => entry.by), [[3], [1, 2]]);
  m.until('score');
  assert.deepEqual(Object.fromEntries(m.game.scores), { 1: POINTS.shared, 2: POINTS.shared, 3: POINTS.own, 4: 0 });
  m.until('judge');
  assert.deepEqual(m.last(1, 'state').list.find((entry) => entry.by.length === 2).texts, ['Slovenia', 'Slowenien']);
  m.until('score');
  m.until('judge');
  m.until('score');
  assert.equal(m.game.scores.get(1), 2 * POINTS.shared + POINTS.only);
  // Nobody wrote anything for the rest, so there is nothing to judge.
  m.game.step();
  m.until('board');
  assert.deepEqual(m.last(4, 'state').gained, { 1: 30, 2: 10, 3: 20 });
});

test('a third of the others strikes an answer out', () => {
  assert.deepEqual([1, 2, 3, 4, 6, 7, 9, 19].map(needed), [1, 1, 1, 2, 2, 3, 3, 7]);
  const m = match(6);
  m.until('write');
  m.write(1, 'Sausage town');
  m.write(2, 'Sarajevo');
  m.write(3, 'Stuttgart');
  m.until('judge');
  m.object(1, 'Sausage town'); // the own one: no say
  m.object(4, 'Sausage town');
  m.object(4, 'Sausage town'); // counts once
  m.object(5, 'Sarajevo');
  m.object(6, 'Sarajevo');
  m.object(6, 'Sarajevo', false); // taken back
  m.game.step();
  assert.deepEqual(m.last('screen', 'votes').no[m.at('Sausage town')], 1);
  m.object(5, 'Sausage town');
  m.until('score');
  assert.deepEqual(Object.fromEntries(m.game.scores), { 1: 0, 2: POINTS.own, 3: POINTS.own, 4: 0, 5: 0, 6: 0 });
});

test('the clock does not wait once all people are through', () => {
  const m = match(4, { bots: [3, 4] });
  m.until('write');
  m.write(1, 'Sarajevo', 'Spain', 'Sava', 'Sa', 'Graz');
  m.game.onInput(1, { stop: true });
  assert.equal(m.game.stopped, null, 'not everything starts with S');
  m.game.categories.forEach((_, i) => m.game.onInput(1, { round: 0, i, text: 'Something' }));
  m.game.onInput(1, { stop: true });
  assert.equal(m.game.stopped, 1);
  assert.equal(m.game.msLeft, 15_000);
  m.game.categories.forEach((_, i) => m.game.onInput(2, { round: 0, i, text: 'Someone' }));
  m.game.step();
  assert.ok(m.game.msLeft <= 2000);
  m.until('judge');
  m.ready(1);
  m.game.step();
  assert.ok(m.game.msLeft > 2000);
  m.ready(2);
  m.game.step();
  assert.ok(m.last(1, 'state').ms <= 2000);
});

test('odd input changes nothing', () => {
  const m = match(2);
  const odd = [{}, { i: 0, text: 'Split' }, { stop: true }, { ready: true }, { round: 0, i: 'length', text: 'S' }, { round: 0, i: -1, text: 'Split' }, { round: 0, i: 99, text: 'Split' },
    { round: 0, i: 1.5, text: 'Split' }, { round: 0, i: 0, text: { a: 1 } }, { round: 0, category: 0, i: 'length', no: true }, { round: 0, category: 0, i: 7, no: true }, { round: 0, category: 0, i: 0, no: 'yes' }];
  for (const phase of ['letter', 'write', 'judge']) {
    m.until(phase);
    for (const input of odd.filter((x) => phase !== 'write' || x.i !== 0 || typeof x.text !== 'string')) m.game.onInput(1, input);
    if (phase === 'write') {
      assert.equal(m.game.answers.size, 0);
      m.write(2, 'Split');
    }
  }
  assert.equal(m.game.list[0].no.size, 0);
  assert.equal(m.game.stopped, null);
});

test('only the host pauses and skips ahead', () => {
  const m = match(3);
  m.until('write');
  m.write(1, 'Split');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'write', 'nobody loses time to write');
  m.game.onInput(2, { pause: true });
  assert.equal(m.game.paused, false);
  m.game.onInput(1, { pause: true });
  const left = m.game.msLeft;
  m.game.step();
  assert.equal(m.game.msLeft, left);
  m.game.onInput(1, { pause: false });
  m.until('judge');
  m.game.onInput(2, { next: true });
  assert.equal(m.game.phase, 'judge');
  m.game.onInput(1, { next: true });
  assert.equal(m.game.phase, 'score');
});

test('people come and go', () => {
  const m = match(3);
  m.until('write');
  m.write(2, 'Split');
  m.write(3, 'Sofia');
  m.until('judge');
  m.here = [1, 3, 4];
  m.game.onPlayerRemoved(2);
  m.game.onPlayerConnected(4);
  assert.equal(m.last(4, 'state').list.length, 2);
  m.until('board');
  assert.deepEqual([...m.game.scores], [[1, 0], [3, POINTS.own], [4, 0]]);
});

test('twenty people, most of them bots, play a whole match', () => {
  const m = match(20, { bots: Array.from({ length: 19 }, (_, i) => i + 2), letter: null });
  const letters = new Set();
  let longest = 0;
  let steps = 0;
  for (; steps < 20_000 && !m.standings; steps++) {
    m.game.step();
    letters.add(m.game.letter);
    longest = Math.max(longest, JSON.stringify(m.last(1, 'state')).length);
  }
  assert.equal(letters.size, 4);
  assert.equal(m.standings.length, 20);
  assert.ok(m.standings[0].score > 0);
  assert.ok(m.standings.every((s, i, all) => !i || all[i - 1].score >= s.score));
  assert.ok(longest < 5000, `${longest} bytes`);
  assert.ok(steps * 0.2 < 16 * 60, `${steps * 0.2} seconds`);
});

test('options are checked', () => {
  assert.deepEqual(InitialPanic.cleanOptions({ rounds: 6, categories: 9, seconds: '60' }), { rounds: 6, categories: 5, seconds: 90 });
  assert.deepEqual(InitialPanic.cleanOptions(null), InitialPanic.defaults);
});
