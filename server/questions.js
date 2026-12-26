// Keeps the team's own quiz questions on disk, takes new ones from the form at
// /questions.html, and stocks up on questions from the Open Trivia Database.
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LEVELS, cleanQuestion, sharedBank } from '../src/games/team-quiz/questions.js';
import { getJson } from './online.js';

const MAX_BODY = 4096;
const MAX_QUESTIONS = 3000;
const MAX_WRITES_PER_MINUTE = 60;

/**
 * dir: where to keep the questions; without it they are gone after a restart.
 * key: whoever has it may hand in questions. Made up and kept in dir if missing.
 */
export async function openQuestions({ dir = null, key, trivia = false, bank = sharedBank } = {}) {
  const file = dir && join(dir, 'questions.json');
  bank.own.clear();
  if (dir) {
    await mkdir(dir, { recursive: true });
    for (const saved of await readList(file)) {
      const question = cleanQuestion(saved);
      if (!question) continue;
      bank.own.set(saved.id, { ...question, id: saved.id, secret: saved.secret, uses: saved.uses ?? 0 });
      bank.setUses(question, saved.uses ?? 0);
    }
  }
  key ||= await keyFrom(dir);
  if (key.length < 12) throw new Error('QUIZ_KEY must have at least 12 characters.');

  // One write after the other, each to a new file first, so that a power cut
  // never leaves half a list behind.
  let writing = Promise.resolve();
  const save = () => {
    if (!file) return Promise.resolve();
    writing = writing.catch(() => {}).then(async () => {
      await writeFile(`${file}.new`, JSON.stringify([...bank.own.values()], null, 1));
      await rename(`${file}.new`, file);
    });
    return writing;
  };
  bank.onAsked = (question) => {
    if (!bank.own.has(question.id)) return;
    question.uses++;
    save().catch((error) => console.error('Could not save the questions:', error.message));
  };

  const stock = trivia ? stockTrivia(bank) : null;
  bank.onLow = () => stock?.fill();
  stock?.fill();

  let minute = 0;
  let writes = 0;
  const tooMany = () => {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) { minute = now; writes = 0; }
    return ++writes > MAX_WRITES_PER_MINUTE;
  };

  async function handle(request, response) {
    const reply = (status, body) => response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    }).end(JSON.stringify(body));
    try {
      const id = request.url.split('?')[0].slice('/api/questions/'.length);
      if (!sameText(request.headers['x-quiz-key'], key)) {
        return reply(403, { error: 'This link is not valid. Ask your host for a new one.' });
      }
      if (request.method === 'GET' && !id) return reply(200, count(bank));
      if (request.method !== 'POST' && request.method !== 'DELETE') return reply(405, { error: 'Not possible.' });
      if (tooMany()) return reply(429, { error: 'Too many questions at once. Wait a minute.' });

      if (request.method === 'DELETE') {
        const question = bank.own.get(id);
        if (!question || !sameText(request.headers['x-question-secret'], question.secret)) return reply(404, { error: 'This question is not there any more.' });
        bank.own.delete(id);
        await save();
        return reply(200, count(bank));
      }

      if (id) return reply(404, { error: 'Not found.' });
      if (bank.own.size >= MAX_QUESTIONS) return reply(409, { error: 'The question list is full.' });
      const question = cleanQuestion(await readBody(request));
      if (!question) return reply(400, { error: 'Fill in the question and four different answers.' });
      if ([...bank.own.values()].some((q) => q.q.toLowerCase() === question.q.toLowerCase())) return reply(409, { error: 'Somebody has already handed in this question.' });
      const stored = { ...question, id: randomUUID(), secret: randomUUID(), uses: 0 };
      bank.own.set(stored.id, stored);
      try { await save(); } catch (error) { bank.own.delete(stored.id); throw error; }
      return reply(201, { id: stored.id, secret: stored.secret, ...count(bank) });
    } catch (error) {
      if (error instanceof BadBody) return reply(400, { error: 'That could not be read.' });
      console.error('Question form:', error);
      return reply(500, { error: 'The question could not be saved. Try again.' });
    }
  }

  // Resolves when everything is on disk.
  const close = async () => {
    stock?.stop();
    await writing.catch(() => {});
  };

  return { key, handle, close };
}

const count = (bank) => ({ total: bank.own.size });

function sameText(given, wanted) {
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(wanted);
  return a.length === b.length && timingSafeEqual(a, b);
}

class BadBody extends Error {}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadBody();
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); } catch { throw new BadBody(); }
}

async function readList(file) {
  let text;
  try { text = await readFile(file, 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return JSON.parse(text); // a damaged file stops the start, instead of being overwritten
}

async function keyFrom(dir) {
  const fresh = randomBytes(9).toString('base64url');
  if (!dir) return fresh;
  const file = join(dir, 'quiz-key.txt');
  try {
    const kept = (await readFile(file, 'utf8')).trim();
    if (kept) return kept;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await writeFile(file, `${fresh}\n`, { mode: 0o600 });
  return fresh;
}

// ---- Open Trivia Database: https://opentdb.com, questions under CC BY-SA 4.0

const TRIVIA_URL = 'https://opentdb.com';
const ENOUGH = 15; // a level is stocked up when it falls below this
const BETWEEN_CALLS_MS = 5500; // the service allows one call every five seconds
const AFTER_FAILURE_MS = 120_000;

export function stockTrivia(bank, load = getJson, { pause = BETWEEN_CALLS_MS, retry = AFTER_FAILURE_MS } = {}) {
  let token = null;
  let timer = null;
  let trouble = null; // the last reason in the log, so that it is not repeated every time

  const call = (path) => load(`${TRIVIA_URL}/${path}`);

  async function next() {
    const level = LEVELS.find((l) => bank.trivia[l].length < ENOUGH);
    if (!level) return null;
    if (!token) {
      token = (await call('api_token.php?command=request')).token;
      return pause;
    }
    const { response_code: code, results = [] } = await call(`api.php?amount=50&type=multiple&encode=url3986&difficulty=${level}&token=${token}`);
    if (code === 3 || code === 4) { token = null; return pause; } // expired, or everything was asked
    if (code !== 0) throw new Error(`answer code ${code}`);
    if (trouble) console.log('Open Trivia Database is available again.');
    trouble = null;
    const known = new Set(bank.trivia[level].map((q) => q.q));
    for (const r of results) {
      const question = cleanQuestion(fromTrivia(r));
      if (question && !known.has(question.q)) bank.trivia[level].push(question);
    }
    return pause;
  }

  const run = async () => {
    let wait;
    try { wait = await next(); } catch (error) {
      const reason = reasonFor(error);
      if (reason !== trouble) console.error(`Open Trivia Database cannot be reached (${reason}). Using other questions for now.`);
      trouble = reason;
      wait = retry;
    }
    if (timer === 'stopped') return;
    timer = wait === null ? null : setTimeout(run, wait);
    timer?.unref?.();
  };

  return {
    fill() { if (timer === null) { timer = 'running'; run(); } },
    stop() { clearTimeout(timer); timer = 'stopped'; },
  };
}

// With several addresses to try, the reasons are in a list and the message is empty.
function reasonFor(error) {
  const { code, syscall, message } = error.errors?.[0] ?? error;
  return code && syscall ? `${code}, ${syscall}` : message;
}

function fromTrivia(r) {
  try {
    return {
      q: decodeURIComponent(r.question),
      right: decodeURIComponent(r.correct_answer),
      wrong: r.incorrect_answers.map(decodeURIComponent),
      level: decodeURIComponent(r.difficulty),
      cat: decodeURIComponent(r.category).replace(/^(Entertainment|Science): /, ''),
    };
  } catch { return null; }
}
