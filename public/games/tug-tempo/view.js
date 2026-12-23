import { colorOf } from '../../palette.js';
import { createField } from './field.js';
import { createLane } from './lane.js';
import { CREW_COLORS, GRADES, Judge, PULL, makeChart } from './rules.js';
import { createSound } from './sound.js';
import { css } from './style.js';

const SOUND_AHEAD_MS = 250;
const SEE_THE_END_MS = 1300;
const SAMPLES = 6; // answers from the server until its clock is known well enough
const OFFSETS = 'tug-tempo-offsets'; // the delay of this device, learned in earlier rounds

export const view = {
  about: 'Tug of war to the beat. Tap in time with your crew and drag the knot over your line. '
    + 'A crew pulls with the average of its people, so small crews are as strong as large ones. '
    + 'Set up locations under team rankings and every location pulls for itself.',
  scoring: 'Each round gives your crew one point for every crew you leave behind. Everyone gets the points of their crew.',
  options: [
    { key: 'rounds', label: 'Rounds', values: [1, 3, 5] },
    { key: 'tempo', label: 'Tempo', values: ['easy', 'normal', 'fast'] },
    { key: 'crews', label: 'Crews', values: ['by location', 2, 3, 4] },
  ],
  createView,
};

// me is null on a big screen, which only watches.
function createView({ root, me, room, send }) {
  const el = (tag, className, parent, text = '') => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    parent?.append(node);
    return node;
  };
  const watching = me === null;
  const page = el('div', watching ? 'tt big' : 'tt');
  el('style', '', page, css);
  const top = el('div', 'tt-top', page);
  const crewList = el('ul', 'tt-crews', top);
  const info = el('div', 'tt-info', top);
  const roundText = el('span', '', info);
  const soundButton = el('button', '', info);
  soundButton.type = 'button';
  soundButton.hidden = watching;
  const fieldBox = el('div', 'tt-field', page);
  const field = createField(fieldBox.appendChild(document.createElement('canvas')));
  const say = el('div', 'tt-say', fieldBox);
  say.setAttribute('role', 'status');
  const gradeText = el('div', 'tt-grade', fieldBox);
  const laneBox = el('div', 'tt-lane', page);
  const lane = createLane(laneBox.appendChild(document.createElement('canvas')));
  root.append(page);

  const sound = createSound();
  let players = new Map();
  let state = null; // the last sync
  let chart = null;
  let judge = null;
  let crews = []; // { name, score, gain, at, shown, force }
  let people = []; // { id, crew, grade, pull }
  let tally = { hits: 0, perfect: 0, notes: 0 };
  let soundTick = 0;
  let soundNote = 0;
  let pressedAt = -Infinity;
  let sayLater = 0;
  const offsets = readOffsets();

  // ---- the server's clock
  // Everybody hears the same beat at the same moment. The clock is set before
  // a round and then left alone, so the beat never jumps while people tap.

  let ahead = null; // server clock minus performance.now()
  let samples = [];
  function ping() { send({ k: 'ping', c: performance.now() }); }
  function onPong({ c, at }) {
    const now = performance.now();
    samples.push({ trip: now - c, ahead: at - (c + now) / 2 });
    if (samples.length > SAMPLES * 2) samples.shift();
    const best = samples.reduce((a, b) => (b.trip < a.trip ? b : a));
    const settled = ahead !== null && state?.phase === 'pull' && roundTime() > -1500 && samples.length > 1;
    if (!settled || Math.abs(best.ahead - ahead) > 250) ahead = best.ahead;
    if (samples.length < SAMPLES) setTimeout(() => state && page.isConnected && ping(), 120);
  }
  const roundTime = (at = performance.now()) => at + ahead - state.zero;
  const pinger = watching ? 0 : setInterval(ping, 2000);

  // ---- messages

  function onSync(message) {
    const fresh = state?.round !== message.round;
    const ended = !fresh && state.phase === 'pull' && message.phase === 'result';
    state = message;
    if (ahead === null) { // good enough until the first answer
      ahead = message.now - performance.now();
      if (!watching) ping();
    }
    crews = message.crews.map((c, i) => ({ ...c, at: c.at / 1000, shown: fresh ? c.at / 1000 : crews[i]?.shown ?? 0, force: 0 }));
    const before = new Map(people.map((p) => [p.id, p]));
    people = message.people.map(([id, crew]) => ({ grade: null, pull: 0, ...before.get(id), id, crew }));
    if (fresh) {
      chart = makeChart(message.beat);
      judge = new Judge(chart.notes, offsets);
      tally = { hits: 0, perfect: 0, notes: 0 };
      // Whoever comes in later starts with what is still ahead.
      const time = roundTime();
      while (judge.next < chart.notes.length && chart.notes[judge.next].t < time) judge.next++;
      soundTick = chart.ticks.findIndex((t) => t.t >= time);
      soundNote = judge.next;
      if (soundTick < 0) soundTick = chart.ticks.length;
      for (const p of people) p.grade = null;
    }
    if (ended) {
      sound.stop();
      const own = mine();
      if (!watching) sound.end(own && message.winners.includes(own.crew));
      keepOffsets(offsets);
    }
    showCrews();
    clearTimeout(sayLater);
    if (ended) sayLater = setTimeout(showMessage, SEE_THE_END_MS); // first, watch the last pull
    else showMessage();
  }

  function onNote({ at, f, g }) {
    at.forEach((value, i) => { if (crews[i]) Object.assign(crews[i], { at: value / 1000, force: f[i] / 100 }); });
    [...g].forEach((sign, i) => {
      const p = people[i];
      if (!p) return;
      p.grade = sign === '-' ? null : Number(sign);
      if (p.id !== me && p.grade) p.pull = PULL[p.grade]; // the own figure has moved already
    });
    showPlaces();
  }

  // ---- tapping

  const mine = () => people.find((p) => p.id === me);

  function tap(event) {
    sound.wake();
    if (!state || state.phase !== 'pull' || !mine()) return;
    const now = performance.now();
    // The moment of the touch, not the moment the page got around to it.
    const at = Math.abs(now - event.timeStamp) < 500 ? event.timeStamp : now;
    pressedAt = now;
    const time = roundTime(at);
    if (time < -300) return;
    passMissed(time);
    const verdict = judge.tap(time);
    if (verdict) report(verdict);
    else if (judge.spoiled === judge.next && judge.next < chart.notes.length) showGrade('Too many taps', 0);
  }

  function report({ n, error, grade, early, spoiled }) {
    const { kind } = chart.notes[n];
    send({ k: 'hit', r: state.round, n, e: error });
    if (kind) {
      tally.notes++;
      if (grade) tally.hits++;
      if (grade === 3) tally.perfect++;
    }
    const own = mine();
    if (grade && own) own.pull = PULL[grade];
    if (early === undefined) { if (kind) showGrade('Miss', 0); return; }
    lane.burst(grade, kind);
    sound.tap(grade);
    showGrade(spoiled ? 'Too many taps' : grade ? GRADES[grade] : early ? 'Too early' : 'Too late', grade);
  }

  function passMissed(time) {
    for (const n of judge.expire(time)) report({ n, error: null, grade: 0 });
  }

  function showGrade(text, grade) {
    gradeText.textContent = text;
    gradeText.style.color = ['#ff6a4d', '#c5cacb', '#8fdcf5', '#f8d2b0'][grade];
    gradeText.classList.remove('pop');
    void gradeText.offsetWidth; // starts the animation again
    gradeText.classList.add('pop');
  }

  // ---- time

  function schedule() {
    if (!state || state.phase !== 'pull') return;
    const time = roundTime();
    if (!watching && mine()) passMissed(time);
    if (watching) { // nobody taps here: the notes just go by
      while (judge.next < chart.notes.length && chart.notes[judge.next].t < time) lane.burst(2, chart.notes[judge.next++].kind);
      return;
    }
    const { ticks, notes } = chart;
    // What is already over, for example after the tab was in the background, stays silent.
    for (; soundTick < ticks.length && ticks[soundTick].t < time + SOUND_AHEAD_MS; soundTick++) {
      if (ticks[soundTick].t > time - 30) sound.tick(ticks[soundTick], ticks[soundTick].t - time);
    }
    for (; soundNote < notes.length && notes[soundNote].t < time + SOUND_AHEAD_MS; soundNote++) {
      if (notes[soundNote].t > time - 30) sound.note(notes[soundNote].kind, notes[soundNote].t - time);
    }
  }
  const scheduler = setInterval(schedule, 60); // also runs while the page is not drawn

  let last = performance.now();
  let frame = requestAnimationFrame(function loop(now) {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    if (!state) return;
    const pulling = state.phase === 'pull';
    const time = roundTime();
    if (pulling && !watching && mine()) passMissed(time);
    const strength = pulling ? beatAt(time) : 0;
    for (const c of crews) c.shown += (c.at - c.shown) * (1 - Math.exp(-dt * 7));
    for (const p of people) p.pull *= Math.exp(-dt * 5);
    const cheer = state.phase === 'pull' ? 0 : Math.abs(Math.sin(now / 160));
    field.draw({
      first: Math.max(0, mine()?.crew ?? 0),
      beat: strength,
      crews: crews.map((c, i) => ({
        name: c.name, at: c.shown, force: c.force,
        people: people.filter((p) => p.crew === i).map((p) => {
          const player = players.get(p.id);
          return {
            avatar: player?.avatar ?? 0, color: colorOf(player?.color ?? 0), me: p.id === me,
            away: player?.online === false, pull: state.winners.includes(i) ? cheer : p.pull,
          };
        }),
      })),
    });
    lane.draw({ notes: pulling ? chart.notes : [], next: judge.next, time, beat: strength, pressed: now - pressedAt < 90 });
    showCount();
  });

  function beatAt(time) {
    for (let n = Math.min(judge.next, chart.notes.length - 1); n >= 0; n--) {
      const since = time - chart.notes[n].t;
      if (since >= 0) return Math.max(0, 1 - since / 260);
    }
    return 0;
  }

  // ---- words

  function setPlayers(next) {
    players = new Map(next.players.map((p) => [p.id, p]));
  }

  function showCrews() {
    const own = mine();
    crewList.replaceChildren(...state.crews.map((c, i) => {
      const item = el('li', own?.crew === i ? 'mine' : '');
      item.style.setProperty('--crew', CREW_COLORS[i]);
      const count = people.filter((p) => p.crew === i).length;
      el('b', '', item, c.name);
      el('small', '', item, count === 1 ? '1 person' : `${count} people`);
      el('strong', '', item, c.score);
      return item;
    }));
    roundText.textContent = `Round ${state.round} of ${state.rounds}`;
  }

  let leader = -1;
  function showPlaces() {
    const best = crews.reduce((a, c, i) => (c.at > crews[a].at ? i : a), 0);
    if (best === leader) return;
    leader = best;
    [...crewList.children].forEach((item, i) => item.classList.toggle('leads', i === best));
  }

  let count = null;
  function showCount() {
    const left = state.phase === 'pull' ? Math.ceil(-roundTime() / 1000) : 0;
    const key = `${state.phase}${state.round}${Math.max(0, left)}`;
    if (key === count) return;
    count = key;
    if (state.phase === 'pull') showMessage();
  }

  function showMessage() {
    const own = mine();
    const parts = [];
    const names = state.winners.map((i) => state.crews[i].name);
    const win = (list) => `${list.join(' and ')} ${list.length > 1 ? 'share' : 'wins'}`;
    if (state.phase === 'pull') {
      const left = Math.ceil(-roundTime() / 1000);
      if (left > 0) {
        parts.push(el('b', '', null, own ? `You pull for ${state.crews[own.crew].name}` : `Round ${state.round}`));
        if (own && state.round === 1) {
          parts.push(el('span', '', null, 'Tap anywhere or press the space bar when the bars meet in the ring. Orange counts double. The first grey ones are for warming up.'));
        }
        parts.push(el('span', 'tt-count', null, left));
      }
    } else {
      const final = state.phase === 'over';
      const best = Math.max(...state.crews.map((c) => c.score));
      parts.push(el('b', '', null, final
        ? `${win(state.crews.filter((c) => c.score === best).map((c) => c.name))} the tug of war`
        : `${win(names)} round\u00a0${state.round}`));
      const list = el('ol');
      state.crews.map((c, i) => ({ ...c, i })).sort((a, b) => (final ? b.score - a.score : b.at - a.at)).forEach((c) => {
        const row = el('li', '', list);
        row.style.setProperty('--crew', CREW_COLORS[c.i]);
        el('span', '', row, c.name);
        el('span', '', row, final ? points(c.score) : `${points(c.score)} (+${c.gain})`);
      });
      parts.push(list);
      if (!final && tally.notes) parts.push(el('span', '', null, `You hit ${tally.hits} of ${tally.notes} beats, ${tally.perfect} of them perfectly.`));
    }
    say.replaceChildren(...parts);
  }
  const points = (n) => (n === 1 ? '1 point' : `${n} points`);

  // ---- input

  function onPointer(event) {
    if (event.target.closest('button') || event.button > 0) return;
    event.preventDefault();
    tap(event);
  }
  function onKey(event) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('button, input')) return;
    if (event.code !== 'Space' && event.code !== 'Enter' && !/^Key[A-Z]$/.test(event.code)) return;
    event.preventDefault();
    tap(event);
  }
  const showSound = () => { soundButton.textContent = sound.muted ? 'Sound off' : 'Sound on'; };
  soundButton.addEventListener('click', () => { sound.toggle(); showSound(); soundButton.blur(); });
  if (!watching) {
    page.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
  }
  const sizes = new ResizeObserver(() => {
    field.resize(fieldBox.clientWidth, fieldBox.clientHeight);
    lane.resize(laneBox.clientWidth, laneBox.clientHeight);
  });
  sizes.observe(fieldBox);
  sizes.observe(laneBox);
  showSound();
  setPlayers(room);

  return {
    onMessage(message) {
      if (message.k === 'sync') onSync(message);
      else if (message.k === 'n') onNote(message);
      else if (message.k === 'pong') onPong(message);
    },
    onRoom: setPlayers,
    destroy() {
      cancelAnimationFrame(frame);
      clearInterval(scheduler);
      clearTimeout(sayLater);
      clearInterval(pinger);
      sizes.disconnect();
      window.removeEventListener('keydown', onKey);
      keepOffsets(offsets);
      sound.close();
      page.remove();
    },
  };
}

function readOffsets() {
  try {
    const list = JSON.parse(localStorage.getItem(OFFSETS));
    return Array.isArray(list) ? list.filter((n) => Number.isFinite(n) && Math.abs(n) <= 250).slice(-16) : [];
  } catch { return []; }
}

function keepOffsets(offsets) {
  try { localStorage.setItem(OFFSETS, JSON.stringify(offsets)); } catch { /* learned again next time */ }
}
