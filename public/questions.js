// The form where people hand in quiz questions before the event. The key at the
// end of the link (#...) shows the server that the sender was invited.
const form = document.querySelector('form');
const submit = form.querySelector('button');
const answer = document.getElementById('answer');
const total = document.getElementById('total');
const list = document.querySelector('.tq-mine');

// Storage can be blocked; the page has to work without it.
const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not kept */ } };

let mine = load('quiz-questions') ?? []; // { id, secret, q }, the secret allows removing it
form.elements.by.value = load('quiz-by') ?? '';

async function call(method, path = '', { body, headers } = {}) {
  let response;
  try {
    response = await fetch(`/api/questions${path}`, { method, body: body && JSON.stringify(body), headers: { 'x-quiz-key': decodeURIComponent(location.hash.slice(1)), ...headers } });
  } catch { throw new Error('No connection. Your question is still here, try again.'); }
  const result = await response.json().catch(() => ({ error: 'Something went wrong. Try again.' }));
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  total.textContent = result.total === 1 ? '1 question is in so far.' : `${result.total} questions are in so far.`;
  return result;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { q, right, wrong, cat, level, by } = form.elements;
  const question = { q: q.value, right: right.value, wrong: [...wrong].map((w) => w.value), cat: cat.value, level: level.value, by: by.value };
  submit.disabled = true;
  answer.textContent = '';
  try {
    const { id, secret } = await call('POST', '', { body: question });
    mine = [{ id, secret, q: question.q }, ...mine];
    store('quiz-questions', mine);
    store('quiz-by', question.by);
    for (const field of [q, right, ...wrong, cat]) field.value = '';
    answer.textContent = 'Thank you, your question is in. Have another one?';
    q.focus();
  } catch (error) {
    answer.textContent = error.message;
  }
  submit.disabled = false;
  drawMine();
});

async function remove(question) {
  try {
    await call('DELETE', `/${question.id}`, { headers: { 'x-question-secret': question.secret } });
    answer.textContent = 'The question was removed.';
  } catch (error) {
    answer.textContent = error.message;
    if (error.status !== 404) return;
  }
  mine = mine.filter((m) => m !== question);
  store('quiz-questions', mine);
  drawMine();
}

function drawMine() {
  document.getElementById('mine').hidden = !mine.length;
  list.replaceChildren(...mine.map((question) => {
    const item = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = question.q;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tq-button';
    button.textContent = 'Remove';
    button.addEventListener('click', () => remove(question));
    item.append(text, button);
    return item;
  }));
}

drawMine();
call('GET').catch((error) => { total.textContent = error.message; submit.disabled = error.status === 403; });
