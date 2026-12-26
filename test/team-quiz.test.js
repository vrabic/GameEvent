import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookupWithBackup } from '../server/online.js';
import { openQuestions, stockTrivia } from '../server/questions.js';
import { startServer } from '../server/index.js';
import { LADDERS, TeamQuiz } from '../src/games/team-quiz/game.js';
import { LEVELS, QuestionBank, cleanQuestion } from '../src/games/team-quiz/questions.js';

const make = (q, fields = {}) => ({ q, right: 'yes', wrong: ['no', 'never', 'maybe'], level: 'easy', cat: 'Test', ...fields });

function quiz(count, options = {}, bank = new QuestionBank()) {
  const people = Array.from({ length: count }, (_, i) => ({ id: i + 1, bot: options.bots === true }));
  const all = [];
  const single = [];
  const t = { people, all, single, standings: null };
  t.game = new TeamQuiz({
    players: () => people,
    isHost: (id) => id === 1,
    options: TeamQuiz.cleanOptions(options),
    broadcast: (m) => all.push(structuredClone(m)),
    sendTo: (id, m) => single.push({ id, ...structuredClone(m) }),
    finish: (s) => { t.standings = s; },
    bank,
  });
  t.until = (phase) => { for (let i = 0; i < 1000 && t.game.phase !== phase; i++) t.game.step(); assert.equal(t.game.phase, phase); };
  t.own = (id) => single.findLast((m) => m.id === id && m.k === 'own');
  t.state = () => all.findLast((m) => m.k === 'state');
  t.wrong = () => (t.game.right + 1) % 4;
  return t;
}

test('the last choice before the clock stops counts', () => {
  const t = quiz(3);
  t.game.onInput(1, { pick: t.wrong() });
  t.game.onInput(1, { pick: t.game.right });
  t.game.onInput(2, { pick: t.game.right });
  t.game.onInput(2, { pick: t.wrong() });
  t.until('reveal');
  assert.deepEqual(t.state().scores, { 1: 100, 2: 0, 3: 0 });
  assert.deepEqual(t.state().gains, { 1: 100 });
  t.game.onInput(3, { pick: t.game.right });
  assert.deepEqual(t.state().scores, { 1: 100, 2: 0, 3: 0 });
});

test('a fast right answer earns more, measured at the last change', () => {
  const t = quiz(5);
  const { right } = t.game;
  const wait = (seconds) => { for (let i = 0; i < seconds * 5; i++) t.game.step(); };
  for (const id of [1, 2, 3]) t.game.onInput(id, { pick: right });
  wait(15);
  t.game.onInput(1, { pick: right }); // the same again: no change
  t.game.onInput(2, { pick: t.wrong() });
  t.game.onInput(2, { pick: right });
  t.game.onInput(3, { pick: t.wrong() });
  t.game.onInput(1, { pause: true });
  wait(60);
  t.game.onInput(1, { pause: false });
  wait(15.2); // the clock shows 0, but answers on their way still count
  t.game.onInput(4, { pick: right });
  t.until('reveal');
  assert.deepEqual(t.state().gains, { 1: 100, 2: 75, 4: 50 });
  assert.deepEqual(t.state().scores, { 1: 100, 2: 75, 3: 0, 4: 50, 5: 0 });
});

test('nothing that others can read gives the answer or a pick away', () => {
  const t = quiz(4);
  for (const id of [1, 2, 3]) t.game.onInput(id, { pick: t.game.right });
  t.game.onScreenConnected('screen-1');
  t.game.step();
  t.game.onPlayerConnected(4);
  const open = [...t.all, ...t.single.filter((m) => m.id === 4 || m.id === 'screen-1')];
  assert.ok(open.length >= 5);
  for (const m of open) {
    for (const key of ['right', 'counts', 'gains']) assert.equal(key in m, false, `${m.k} contains ${key}`);
    assert.ok((m.pick ?? null) === null);
  }
  assert.deepEqual(t.all.at(-1), { k: 'answered', ids: [1, 2, 3] });
  assert.ok(t.single.some((m) => m.id === 'screen-1' && m.k === 'state'));
  assert.ok(!t.single.some((m) => m.id === 'screen-1' && m.k === 'own'));
});

test('50:50 removes two wrong answers once per game, and a removed pick', () => {
  const t = quiz(2);
  t.game.random = () => 0;
  const wrong = [0, 1, 2, 3].filter((n) => n !== t.game.right);
  t.game.onInput(1, { joker: 'fifty' });
  const { hidden } = t.own(1);
  assert.equal(hidden.length, 2);
  assert.ok(hidden.every((n) => wrong.includes(n)));
  t.game.onInput(1, { pick: hidden[0] });
  assert.equal(t.own(1).pick, null);
  for (const n of wrong) { t.game.onInput(2, { pick: n }); if (hidden.includes(n)) break; }
  t.game.onInput(2, { joker: 'fifty' });
  const second = t.own(2);
  assert.ok(second.pick === null || !second.hidden.includes(second.pick));
  t.until('board');
  t.until('question');
  t.game.onInput(1, { joker: 'fifty' });
  assert.equal(t.game.hidden.has(1), false);
});

test('Ask the team needs answers from others and counts only theirs', () => {
  const t = quiz(5);
  t.game.onInput(1, { pick: 0 });
  t.game.onInput(2, { pick: 1 });
  t.game.onInput(3, { pick: 1 });
  t.game.onInput(1, { joker: 'ask' });
  assert.equal(t.own(1).ask, false);
  t.game.onInput(4, { pick: 2 });
  t.game.onInput(1, { joker: 'ask' });
  assert.deepEqual(t.own(1).team, [0, 2, 1, 0]);
  assert.equal(t.own(1).ask, true);
});

test('the answer is shown early only when everybody has answered', () => {
  const t = quiz(2);
  t.game.onInput(1, { pick: 0 });
  t.game.onInput(1, { show: true });
  assert.equal(t.game.phase, 'question');
  t.game.onInput(2, { pick: 0 });
  assert.equal(t.game.phase, 'question');
  t.game.onInput(1, { show: true });
  assert.equal(t.game.phase, 'reveal');
});

test('only the host can pause, and the clock and answers stand still', () => {
  const t = quiz(2);
  for (let i = 0; i < 50; i++) t.game.step();
  t.game.onInput(2, { pause: true });
  assert.equal(t.game.paused, false);
  t.game.onInput(1, { pause: true });
  const { ms, paused } = t.state();
  assert.deepEqual({ ms, paused }, { ms: 20_000, paused: true });
  for (let i = 0; i < 1000; i++) t.game.step();
  t.game.onInput(2, { pick: t.game.right });
  t.game.onInput(2, { joker: 'fifty' });
  assert.equal(t.game.phase, 'question');
  assert.equal(t.game.picks.size + t.game.hidden.size, 0);
  t.game.onInput(1, { pause: false });
  assert.equal(t.state().ms, 20_000);
  for (const phase of ['reveal', 'board']) {
    t.until(phase);
    t.game.onInput(1, { pause: true });
    for (let i = 0; i < 1000; i++) t.game.step();
    assert.equal(t.game.phase, phase);
    t.game.onInput(1, { pause: false });
  }
  t.until('question');
  assert.equal(t.game.round, 1);
});

test('garbage input changes nothing', () => {
  const t = quiz(2);
  for (const input of [{}, { pick: 4 }, { pick: -1 }, { pick: '1' }, { pick: 1.5 }, { joker: 'x' }, { joker: {} }, { show: 1 }, { pause: 1 }]) t.game.onInput(1, input);
  assert.equal(t.game.picks.size, 0);
  assert.equal(t.single.length, 0);
});

test('leaving, joining late and small messages with 24 long names', () => {
  const t = quiz(24);
  t.people.push({ id: 25, bot: false });
  t.game.onInput(25, { pick: t.game.right });
  t.people.splice(0, 1);
  t.game.onPlayerRemoved(1);
  t.until('reveal');
  assert.equal(t.state().scores[25], 100);
  assert.equal(1 in t.state().scores, false);
  for (const m of t.all) assert.ok(JSON.stringify(m).length < 1024);
});

for (const rounds of [6, 10, 15]) {
  test(`20 bots play ${rounds} rounds to the end`, () => {
    const t = quiz(20, { rounds, bots: true });
    for (let i = 0; i < 20_000 && !t.standings; i++) t.game.step();
    assert.equal(t.standings.length, 20);
    const reveals = t.all.filter((m) => m.phase === 'reveal');
    assert.equal(reveals.length, rounds);
    assert.equal(new Set(reveals.map((m) => m.q)).size, rounds);
    assert.equal(LADDERS[rounds].length, rounds);
    for (const { id, score } of t.standings) {
      assert.equal(score, reveals.reduce((sum, m) => sum + (m.gains[id] ?? 0), 0));
    }
    assert.ok(t.standings.every((s, i, a) => !i || a[i - 1].score >= s.score));
  });
}

test('options are limited to what the lobby offers', () => {
  assert.deepEqual(TeamQuiz.cleanOptions({ rounds: 1000, seconds: '30', questions: 7 }), TeamQuiz.defaults);
  assert.deepEqual(TeamQuiz.cleanOptions(null), TeamQuiz.defaults);
});

test('questions: own ones first, each once, then trivia, then the starter set', () => {
  const bank = new QuestionBank();
  bank.own.set('a', make('own?'));
  bank.trivia.easy.push(make('trivia?'));
  const drawn = bank.draw(['easy', 'easy', 'easy']);
  assert.deepEqual(drawn.slice(0, 2).map((q) => q.q), ['own?', 'trivia?']);
  assert.ok(!['own?', 'trivia?'].includes(drawn[2].q));
  bank.asked(drawn[0]);
  assert.notEqual(bank.draw(['easy'])[0].q, 'own?');
  bank.own.set('b', make('second?'));
  assert.notEqual(bank.draw(['easy'], { ownFirst: false })[0].q, 'second?');
});

test('questions are checked', () => {
  assert.deepEqual(cleanQuestion(make(' Is\n it? ', { by: ' Ana ', extra: 1 })), make('Is it?', { by: 'Ana' }));
  for (const bad of [null, {}, make(''), make('x'.repeat(161)), make('a', { wrong: ['no', 'NO', 'x'] }), make('a', { wrong: ['yes', 'b', 'c'] }),
    make('a', { wrong: ['b'] }), make('a', { level: 'extreme' }), make('a', { right: 5 })]) assert.equal(cleanQuestion(bad), null);
});

test('the form: hand in, keep after a restart, count uses, remove', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'quiz-'));
  let bank = new QuestionBank();
  let server = await startServer({ port: 0, questions: { dir, bank } });
  t.after(async () => { await server.close(); await rm(dir, { recursive: true }); });
  const call = (method, path = '', { body, ...headers } = {}) => fetch(`http://localhost:${server.port}/api/questions${path}`, {
    method, body: body && JSON.stringify(body), headers: { 'x-quiz-key': server.quizKey, ...headers },
  });
  assert.equal((await call('POST', '', { body: make('A?'), 'x-quiz-key': 'wrong' })).status, 403);
  const added = await call('POST', '', { body: make('A?') });
  assert.equal(added.status, 201);
  const { id, secret } = await added.json();
  assert.equal((await call('POST', '', { body: make('a?') })).status, 409);
  assert.equal((await call('POST', '', { body: make('B?', { right: 'no' }) })).status, 400);
  assert.equal((await call('POST', '', { body: make('x'.repeat(5000)) })).status, 400);
  assert.deepEqual(await (await call('GET')).json(), { total: 1 });

  bank.asked(bank.own.get(id));
  const key = server.quizKey;
  await server.close();
  bank = new QuestionBank();
  server = await startServer({ port: 0, questions: { dir, bank } });
  assert.equal(server.quizKey, key);
  assert.equal(bank.own.get(id).uses, 1);
  assert.equal(JSON.parse(await readFile(join(dir, 'questions.json'), 'utf8')).length, 1);

  assert.equal((await call('DELETE', `/${id}`, { 'x-question-secret': 'wrong' })).status, 404);
  assert.equal((await call('DELETE', `/${id}`, { 'x-question-secret': secret })).status, 200);
  assert.equal(bank.own.size, 0);
});

test('a short key is refused', async () => {
  await assert.rejects(openQuestions({ key: 'short', bank: new QuestionBank() }));
});

const settle = async (done) => { for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(done()); };

test('trivia is fetched for every level, decoded, and a used-up token renewed', async () => {
  const bank = new QuestionBank();
  let tokens = 0;
  let calls = 0;
  const fake = async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/api_token.php') return { response_code: 0, token: `t${++tokens}` };
    if (++calls === 2) return { response_code: 4, results: [] };
    const level = searchParams.get('difficulty');
    return { response_code: 0, results: Array.from({ length: 50 }, (_, i) => ({
      type: 'multiple', difficulty: level, category: encodeURIComponent('Entertainment: Video Games'), question: encodeURIComponent(`Who's "${level}" & ${i}?`),
      correct_answer: 'Caf%C3%A9', incorrect_answers: ['a', 'b', 'c'],
    })) };
  };
  const stock = stockTrivia(bank, fake, { pause: 1, retry: 1 });
  stock.fill();
  await settle(() => LEVELS.every((l) => bank.trivia[l].length === 50));
  stock.stop();
  assert.equal(tokens, 2);
  const { q, right, cat } = bank.trivia.hard[0];
  assert.deepEqual({ q, right, cat }, { q: 'Who\'s "hard" & 0?', right: 'Café', cat: 'Video Games' });
});

test('without the trivia service the quiz still has questions', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const bank = new QuestionBank();
  let tries = 0;
  const offline = Object.assign(new Error('getaddrinfo EAI_AGAIN'), { code: 'EAI_AGAIN', syscall: 'getaddrinfo' });
  const stock = stockTrivia(bank, async () => { tries++; throw offline; }, { pause: 1, retry: 1 });
  stock.fill();
  await settle(() => tries > 2);
  stock.stop();
  assert.equal(bank.draw(LEVELS).length, 3);
  assert.equal(log.mock.callCount(), 1, 'the same reason is logged once');
  assert.match(log.mock.calls[0].arguments[0], /EAI_AGAIN, getaddrinfo/);
});

test('a name server that does not answer is replaced by the backup', async () => {
  const down = (host, options, done) => done(new Error('system'));
  const up = (host, options, done) => done(null, '10.0.0.1', 4);
  const backup = (host, done) => done(null, ['10.0.0.2']);
  const noBackup = (host, done) => done(new Error('backup'));
  const ask = (lookup, options) => new Promise((resolve) => { lookup('host', options, (...answer) => resolve(answer)); });
  assert.deepEqual(await ask(lookupWithBackup(up, noBackup), {}), [null, '10.0.0.1', 4]);
  assert.deepEqual(await ask(lookupWithBackup(down, backup), {}), [null, '10.0.0.2', 4]);
  assert.deepEqual(await ask(lookupWithBackup(down, backup), { all: true }), [null, [{ address: '10.0.0.2', family: 4 }]]);
  assert.equal((await ask(lookupWithBackup(down, noBackup), {}))[0].message, 'system');
});
