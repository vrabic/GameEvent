import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { HEIGHT, ROOMS, WIDTH, consoleNear, createDeck, distancesTo, walk, zoneAt } from './deck.js';
import { createJob } from './jobs.js';
import { Renderer } from './render.js';
import { Sound } from './sound.js';
import { style } from './style.js';

const MOVE_KEYS = {
  KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0],
  ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0],
};
const STICK_RANGE = 45;
const HULL_BLOCKS = 20;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const el = (tag, className, ...content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...content.filter((c) => c !== null && c !== undefined));
  return node;
};
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export const view = {
  about: 'Keep the ship in one piece until you are home. A few of you are secretly rigging the consoles: talk, vote, and lock up the right ones. Best with everybody in a call.',
  scoring: 'The side that wins gets 100 points. The crew adds one per repair, up to 30, and ten for each vote against a real traitor. Traitors add ten per blast, up to 50.',
  options: [
    { key: 'traitors', label: 'Traitors (fewer in a small crew)', values: [1, 2, 3] },
    { key: 'shifts', label: 'Shifts until home', values: [3, 4, 5] },
    { key: 'talk', label: 'Seconds to talk and vote', values: [60, 90, 120, 180] },
  ],
  createView,
};

function createView({ root, me, room: firstRoom, send }) {
  let room = firstRoom;
  let state = null;
  let secret = { role: 'crew' };
  let deck = null;
  let endsAt = 0;
  let darkUntil = 0;
  let pauseUntil = 0;
  let mine = null; // the own body, moved here at once and corrected by the server
  let server = null; // where the server has it
  const bodies = new Map(); // seat => what is seen of the others
  let near = -1;
  let job = null;
  let myVote; // undefined until voted, null for nobody
  let says = [];
  let notes = new Map(); // room => names seen at work there in this shift
  let blasts = [];
  let shake = 0;
  const ways = new Map(); // console => steps to it
  let goalAt = -1; // the broken console the arrow leads to

  const sound = new Sound();
  const watching = me === null;
  const game = el('div', 'hull-truth');
  const sea = el('canvas', 'ht-sea');
  const renderer = new Renderer(sea);

  const hullText = el('span');
  const clock = el('span');
  const blocks = el('div', 'ht-blocks', ...Array.from({ length: HULL_BLOCKS }, () => el('i')));
  const gauges = el('div', 'ht-gauges ht-glass', el('p', '', hullText, clock), blocks);
  const role = button('ht-role', 'Hold to see your role', () => {});
  const plan = el('canvas');
  plan.width = WIDTH * 6;
  plan.height = HEIGHT * 6;
  const planBox = el('div', 'ht-plan ht-glass', plan);
  const hud = el('div', 'ht-hud', gauges, role, planBox);
  const ticker = el('div', 'ht-ticker');
  ticker.setAttribute('aria-live', 'polite');
  const hint = el('p', 'ht-hint');
  const repair = button('primary', '', () => work(false));
  const rig = button('', '', () => work(true));
  const lights = button('', '', cutLights);
  const cover = el('p', 'ht-cover ht-glass');
  const actions = el('div', 'ht-actions', cover, lights, rig, repair);
  const jobBox = el('div', 'ht-job ht-glass');
  const stick = el('div', 'ht-stick', el('i'));
  const page = el('div', 'ht-page');
  jobBox.hidden = stick.hidden = page.hidden = true;
  role.hidden = planBox.hidden = actions.hidden = hint.hidden = watching;
  game.append(sea, hud, ticker, hint, actions, stick, jobBox, page);
  root.append(el('style', '', style), game);

  function button(className, label, act) {
    const node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', () => { sound.unlock(); act(); node.blur(); });
    return node;
  }

  const STRANGER = { name: 'Someone who left', color: 21, avatar: 0 };
  const player = (id) => room.players.find((p) => p.id === id) ?? STRANGER;
  const nameOf = (id) => (id === me ? 'you' : player(id).name);
  const isTraitor = () => secret.role === 'traitor';
  const jailedRole = (id) => state.jailed.find(([jailed]) => jailed === id)?.[1];
  const face = (id) => avatarNode(player(id).avatar, colorOf(player(id).color));
  const roomOf = (console) => ROOMS[deck.consoles[console].room].name;

  // ---- the role stays covered: somebody may sit next to you

  const cloak = () => setText(role, 'Hold to see your role');
  role.addEventListener('pointerdown', () => {
    const mates = (secret.mates ?? []).map(nameOf);
    setText(role, isTraitor() ? `Traitor${mates.length ? `, with ${listed(mates)}` : ''}` : 'Crew');
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) role.addEventListener(type, cloak);
  role.addEventListener('contextmenu', (event) => event.preventDefault());

  // ---- walking

  const keys = new Set();
  let finger = null;
  let sent = '0 0';

  function heading() {
    if (job || state?.phase !== 'shift') return [0, 0];
    if (finger) return Math.hypot(finger.x, finger.y) < 0.25 ? [0, 0] : [finger.x, finger.y];
    let [x, y] = [0, 0];
    for (const key of keys) { x += MOVE_KEYS[key][0]; y += MOVE_KEYS[key][1]; }
    const length = Math.max(1, Math.hypot(x, y));
    return [x / length, y / length];
  }

  // In steps of a sixteenth of a turn, so that a finger does not send a message per pixel.
  function steer() {
    let [x, y] = heading();
    if (x || y) {
      const angle = Math.round(Math.atan2(y, x) / (Math.PI / 8)) * (Math.PI / 8);
      [x, y] = [Math.cos(angle), Math.sin(angle)].map((v) => Math.round(v * 100) / 100);
    }
    const text = `${x} ${y}`;
    if (text !== sent) { sent = text; send({ x, y }); }
    return [x, y];
  }

  const abort = new AbortController();
  const listen = (target, type, handler) => target.addEventListener(type, handler, { signal: abort.signal, passive: false });

  if (!watching) {
    listen(window, 'keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || state?.phase !== 'shift') return;
      if (event.target.closest?.('input, textarea, select, dialog')) return;
      const { code } = event;
      const known = code in MOVE_KEYS || ['Space', 'KeyE', 'KeyR', 'KeyL', 'Escape'].includes(code) || (job && /Digit|Numpad|Enter/.test(code));
      if (!known) return;
      event.preventDefault();
      sound.unlock();
      if (event.repeat) return;
      if (code in MOVE_KEYS) keys.add(code);
      if (job) return code === 'Escape' ? leaveJob() : job.key(code);
      if (code === 'Space' || code === 'KeyE') work(false);
      if (code === 'KeyR') work(true);
      if (code === 'KeyL') cutLights();
    });
    listen(window, 'keyup', (event) => keys.delete(event.code));
    listen(window, 'blur', () => { keys.clear(); finger = null; stick.hidden = true; });
    listen(sea, 'contextmenu', (event) => event.preventDefault());
    listen(sea, 'pointerdown', (event) => {
      event.preventDefault();
      sound.unlock();
      if (finger || job || state?.phase !== 'shift') return;
      const box = game.getBoundingClientRect();
      finger = { pointer: event.pointerId, x0: event.clientX, y0: event.clientY, x: 0, y: 0 };
      stick.style.left = `${event.clientX - box.left}px`;
      stick.style.top = `${event.clientY - box.top}px`;
      stick.firstChild.style.transform = '';
      stick.hidden = false;
    });
    listen(window, 'pointermove', (event) => {
      if (event.pointerId !== finger?.pointer) return;
      const [dx, dy] = [event.clientX - finger.x0, event.clientY - finger.y0];
      const length = Math.max(STICK_RANGE, Math.hypot(dx, dy));
      finger.x = dx / length;
      finger.y = dy / length;
      stick.firstChild.style.transform = `translate(${finger.x * STICK_RANGE}px, ${finger.y * STICK_RANGE}px)`;
    });
    const lift = (event) => { if (event.pointerId === finger?.pointer) { finger = null; stick.hidden = true; } };
    listen(window, 'pointerup', lift);
    listen(window, 'pointercancel', lift);
  }

  // ---- working

  function work(withRig) {
    if (job || near < 0 || state?.phase !== 'shift') return;
    if (withRig && rig.disabled) return;
    if (!withRig && repair.disabled) return;
    send(withRig ? { work: near, rig: true } : { work: near });
  }

  function cutLights() {
    if (isTraitor() && secret.lights && state?.phase === 'shift') send({ lights: true });
  }

  function leaveJob() {
    send({ leave: true });
    closeJob();
  }

  function closeJob() {
    job = null;
    jobBox.hidden = true;
    jobBox.replaceChildren();
  }

  function openJob(index) {
    finger = null;
    stick.hidden = true;
    const wait = el('p', '', 'Checking the console');
    job = createJob(index, () => {
      send({ done: true });
      if (job) { job.key = () => {}; job.frame = undefined; }
      jobBox.replaceChildren(wait);
    }, sound);
    jobBox.replaceChildren(el('h2', '', roomOf(index)), job.node, button('', 'Step away', leaveJob));
    jobBox.hidden = false;
  }

  function showActions() {
    if (watching || !state || state.phase !== 'shift') return;
    const locked = jailedRole(me);
    const traitor = isTraitor();
    const at = near >= 0 ? deck.consoles[near] : null;
    const broken = at && state.consoles[near] === '1';
    const busy = at && [...bodies.values()].some((b) => b.seen && b.console === near);
    label(repair, busy ? 'Taken' : broken || !at ? 'Repair' : 'Inspect', 'E');
    repair.disabled = !at || busy || locked === 'traitor';
    actions.hidden = Boolean(job);
    rig.hidden = !traitor || Boolean(locked);
    lights.hidden = !traitor;
    cover.hidden = rig.hidden || !at;
    if (traitor) {
      const wait = Math.ceil((pauseUntil - performance.now()) / 1000);
      label(rig, wait > 0 ? `Rig in ${wait} s` : 'Rig', 'R');
      rig.disabled = wait > 0 || !at || busy || secret.rigged.includes(near);
      label(lights, secret.lights ? 'Lights out' : 'Lights used', 'L');
      lights.disabled = !secret.lights;
      const names = at ? secret.cover[at.room].map(nameOf) : [];
      setText(cover, names.length ? `A report would also name ${listed(names)}.` : 'Nobody else has worked here. A report would name only you.');
    }
    const touch = matchMedia('(pointer: coarse)').matches;
    setText(hint, locked === 'traitor' ? 'You are caught, but you can still switch the lights off.'
      : locked ? 'You are locked up and steer a repair drone. You can still save the ship.'
        : broken && !busy ? (touch ? 'This console is broken. Tap Repair.' : 'This console is broken. Press E to repair it.')
          : `${touch ? 'Drag anywhere to walk' : 'Walk with the arrow keys'}. The orange arrow leads to a broken console.`);
    hint.hidden = Boolean(job);
  }

  function label(node, text, key) {
    if (node.dataset.text === text) return;
    node.dataset.text = text;
    node.replaceChildren(el('span', '', text), el('kbd', '', key));
  }

  function tell(text, bad) {
    const line = el('p', bad ? 'ht-bad' : '', text);
    ticker.append(line);
    while (ticker.children.length > 3) ticker.firstChild.remove();
    setTimeout(() => line.remove(), 4500);
  }

  // ---- the state

  function onState(next) {
    const fresh = next.phase !== state?.phase || next.shift !== state?.shift;
    if (!deck || deck.open !== next.open) {
      deck = createDeck(next.open);
      renderer.setDeck(deck);
      ways.clear();
    }
    state = next;
    endsAt = performance.now() + state.ms;
    darkUntil = performance.now() + state.dark;
    if (fresh) {
      closeJob();
      sent = '0 0';
      if (state.phase === 'shift') { notes = new Map(); mine = server = null; bodies.clear(); }
      if (state.phase === 'talk') { says = []; myVote = undefined; sound.meeting(); }
      ticker.replaceChildren();
      page.scrollTop = 0;
      page.hidden = state.phase === 'shift';
      hud.hidden = state.phase !== 'shift';
      actions.hidden = hint.hidden = watching || state.phase !== 'shift';
    }
    showShip();
    showPage();
    showActions();
  }

  function showShip() {
    setText(hullText, `Hull ${state.hull}%`);
    const lit = Math.ceil((state.hull / 100) * HULL_BLOCKS);
    [...blocks.children].forEach((block, i) => block.classList.toggle('ht-on', i < lit));
    gauges.classList.toggle('ht-low', state.hull <= 30);
  }

  // ---- everything but the shift is a page

  function showPage() {
    if (state.phase === 'brief') page.replaceChildren(briefPage());
    if (state.phase === 'talk') showTalk();
    if (state.phase === 'verdict') page.replaceChildren(verdictPage());
    if (state.phase === 'over') page.replaceChildren(overPage());
  }

  const faces = (ids) => el('div', 'ht-faces', ...ids.map((id) => el('figure', '', face(id), el('figcaption', '', id === me ? 'You' : player(id).name))));
  const steps = (...lines) => el('ul', 'ht-steps ht-glass', ...lines.map((line) => el('li', '', line)));
  const count = () => el('p', 'ht-count');

  function briefPage() {
    const crew = `${state.traitors === 1 ? 'One of you is a traitor' : `${state.traitors} of you are traitors`}`;
    if (watching) {
      return el('div', 'ht-card', el('h1', '', crew),
        steps('Repair glowing consoles, or the hull gives way.', 'Traitors rig consoles in secret. A rigged one blows up 20 seconds later.',
          'After each shift: read the reports, talk, and vote.'), count());
    }
    if (isTraitor()) {
      return el('div', 'ht-card', el('h1', '', 'You are a traitor'),
        secret.mates.length ? el('p', '', 'On your side:') : el('p', '', 'You work alone.'), secret.mates.length ? faces(secret.mates) : null,
        steps('Your goal: break the ship. Go to a console and choose Rig. It blows up 20 seconds later.',
          'Rig where others have just worked, so that the report names them too.',
          'When all talk and vote: do not get caught.'), count());
    }
    return el('div', 'ht-card', el('h1', '', 'You are crew'), faces([me]),
      el('p', '', `${crew}. Trust nobody.`),
      steps('Follow the orange arrow to a broken console and repair it. At 0% hull you lose.',
        'If a console blows up, a traitor rigged it. A report names the few people it could have been.',
        'After each shift all talk and vote: lock up the traitors, and you win.'), count());
  }

  const inReports = (id) => state.reports.filter((r) => r.who.includes(id)).length;

  function reportLine(report) {
    const who = listed(report.who.map(nameOf));
    const what = report.kind === 'blast'
      ? `${ROOMS[report.room].name} blew up`
      : `${report.by === me ? 'You' : player(report.by).name} found a rigged console in ${ROOMS[report.room].name}`;
    return el('li', report.kind === 'blast' ? 'ht-report' : 'ht-report ht-found', el('b', '', what), el('p', '', report.who.length === 1 ? `Only ${who} worked there.` : `One of these did it: ${who}`));
  }

  let talk = null; // the parts of the meeting page that change while it is open

  function showTalk() {
    if (!talk?.top.isConnected) buildTalk();
    const locked = state.jailed.some(([id]) => id === me);
    const canVote = !watching && !locked;
    // The cards stay in place: replacing one under a finger would swallow the tap.
    for (const id of state.seats) {
      if (!talk.cards.has(id)) {
        const card = button('ht-person', '', () => vote(id));
        card.dataset.id = id;
        talk.cards.set(id, card);
        talk.people.append(card);
      }
      const card = talk.cards.get(id);
      const out = jailedRole(id);
      const n = inReports(id);
      card.hidden = state.gone.includes(id);
      card.disabled = !canVote || id === me || Boolean(out);
      card.classList.toggle('ht-out', Boolean(out));
      card.setAttribute('aria-pressed', String(myVote === id));
      card.replaceChildren(face(id), el('span', '', id === me ? `${player(id).name} (you)` : player(id).name),
        out ? el('small', '', out === 'traitor' ? 'Traitor, locked up' : 'Innocent, locked up')
          : el('small', '', n ? el('b', '', n === 1 ? 'Named once' : `Named ${n} times`) : 'Not named'));
      if (state.voted.includes(id)) card.append(el('span', 'ht-ready', 'voted'));
    }
    talk.nobody.hidden = !canVote;
    talk.nobody.setAttribute('aria-pressed', String(myVote === null));
    setText(talk.ask, locked ? 'You are locked up: you may talk, but not vote.'
      : watching ? 'Vote on your own device.' : state.reports.length ? 'At least one name in each report is a traitor. Tap the person you want to lock up.'
        : 'There is no clue yet. You can lock up nobody and wait for the next shift.');
  }

  function buildTalk() {
    const now = state.reports.filter((r) => r.shift === state.shift);
    const before = state.reports.filter((r) => r.shift !== state.shift);
    talk = { cards: new Map(), people: el('div', 'ht-people'), nobody: button('ht-nobody', 'Lock up nobody', () => vote(null)), ask: el('p'), says: el('ul', 'ht-says') };
    talk.clock = el('div', 'ht-clock');
    talk.top = el('div', 'ht-top', el('div', '', el('h1', '', 'Who was it?')), talk.clock);
    const side = el('div', 'ht-side');
    const section = (title, ...content) => side.append(el('section', 'ht-glass', el('h2', '', title), ...content));
    section('What happened in this shift', now.length ? el('ul', '', ...now.map(reportLine)) : el('p', '', 'Nothing blew up, and nothing was found.'));
    if (!watching && notes.size) {
      section('Whom you saw working', el('ul', '', ...[...notes].map(([at, ids]) => el('li', '', el('b', '', `${ROOMS[at].name}: `), listed([...ids].map((id) => player(id).name))))));
    }
    talk.saysBox = el('section', 'ht-glass', el('h2', '', 'What the bots think'), talk.says);
    talk.saysBox.hidden = true;
    side.append(talk.saysBox);
    if (before.length) section('Earlier shifts', el('ul', '', ...before.map(reportLine)));
    for (const line of says) addSay(line);
    page.replaceChildren(el('div', 'ht-meeting', talk.top,
      el('div', 'ht-crew', el('h2', '', talk.ask), talk.people, talk.nobody), side));
  }

  function addSay({ by, text }) {
    talk.saysBox.hidden = false;
    talk.says.append(el('li', '', el('b', '', `${player(by).name}: `), text));
    talk.says.scrollTop = talk.says.scrollHeight;
  }

  function vote(target) {
    myVote = target;
    send({ vote: target });
    showTalk();
  }

  function verdictPage() {
    const { votes, out, role: was } = state.verdict;
    const tally = new Map();
    for (const [from, target] of votes) tally.set(target, [...(tally.get(target) ?? []), player(from).name]);
    const rows = [...tally].sort((a, b) => b[1].length - a[1].length).map(([target, from]) => el('p', '',
      el('span', '', target === null ? 'Nobody' : player(target).name), el('b', '', String(from.length)), el('span', '', from.join(', '))));
    const left = state.shifts - state.shift;
    return el('div', 'ht-card',
      el('h1', '', out === null ? 'Nobody is locked up' : `${out === me ? 'You are' : `${player(out).name} is`} locked up`),
      out === null ? null : faces([out]),
      el('p', '', out === null ? (rows.length && [...tally].every(([target, from]) => target === null || from.length < tally.get(null)?.length)
        ? 'Most votes were for nobody.' : 'There was no clear majority.') : was === 'traitor' ? 'A real traitor. Well done, crew.' : 'Innocent. The traitors are smiling.'),
      rows.length ? el('div', 'ht-tally ht-glass', ...rows) : null,
      el('p', '', left ? `Hull ${state.hull}%, ${left} ${left === 1 ? 'shift' : 'shifts'} until home.` : `Hull ${state.hull}%. That was the last shift.`));
  }

  function overPage() {
    const crewWon = state.winner === 'crew';
    const caught = state.culprits.every((id) => jailedRole(id) || state.gone.includes(id));
    return el('div', 'ht-card', el('h1', '', crewWon ? 'The crew wins' : 'The traitors win'),
      el('p', '', !crewWon ? (state.hull <= 0 ? 'The hull gave way.' : 'There are too few honest people left to stop them.')
        : caught ? 'Every traitor is locked up.' : `You made it home with ${state.hull}% of the hull.`),
      el('p', '', state.culprits.length === 1 ? 'The traitor was' : 'The traitors were'), faces(state.culprits));
  }

  // ---- what the server says during a shift

  function onFrame({ p }) {
    for (const body of bodies.values()) body.seen = false;
    for (const [seat, x, y, console] of p) {
      const id = state.seats[seat];
      const to = { x: x / 20, y: y / 20 };
      if (id === me) { server = to; mine ??= { ...to }; continue; }
      const body = bodies.get(id) ?? { ...to, fade: 0 };
      if (!body.seen && body.fade <= 0) Object.assign(body, to);
      Object.assign(body, { to, console, seen: true });
      bodies.set(id, body);
      if (console < 0) continue;
      const at = deck.consoles[console].room;
      notes.set(at, (notes.get(at) ?? new Set()).add(id));
    }
  }

  function onEvent({ event, console, by, ms }) {
    if (event === 'dark') {
      darkUntil = performance.now() + ms;
      sound.dark();
      return tell('Lights out', true);
    }
    if (event === 'found') {
      sound.found();
      return tell(`${by === me ? 'You' : player(by).name} found a rigged console in ${roomOf(console)}`);
    }
    const { x, y } = deck.consoles[console];
    blasts.push({ x: x + 0.5, y: y + 0.3, at: performance.now() });
    shake = calm.matches ? 0 : 1;
    sound.blast();
    tell(`Blast in ${roomOf(console)}. Somebody rigged it.`, true);
  }

  // ---- every frame

  let last = performance.now();
  let frame = requestAnimationFrame(function tick(now) {
    frame = requestAnimationFrame(tick);
    const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    if (!state) return;
    const left = Math.ceil(Math.max(0, endsAt - performance.now()) / 1000);
    if (state.phase === 'talk') setText(talk.clock, String(left));
    if (state.phase === 'brief') setText(page.querySelector('.ht-count'), `The shift starts in ${left}`);
    if (state.phase !== 'shift') return;
    setText(clock, `Shift ${state.shift} of ${state.shifts}, ${left} s`);
    job?.frame?.();
    move(seconds);
    const dark = performance.now() < darkUntil && !isTraitor() && !watching;
    const consoles = deck.consoles.map((_, i) => ({ broken: state.consoles[i] === '1', rigged: secret.rigged?.includes(i), near: i === near && !job }));
    blasts = blasts.filter((b) => now - b.at < 900);
    shake = Math.max(0, shake - seconds * 2);
    const drawn = [...bodies].filter(([, b]) => b.fade > 0).map(([id, b]) => ({
      ...b, player: player(id), label: player(id).name, drone: jailedRole(id), mate: secret.mates?.includes(id),
      work: b.console >= 0 ? deck.consoles[b.console] : null,
    }));
    if (mine) drawn.push({ ...mine, fade: 1, player: player(me), label: 'You', drone: jailedRole(me), work: job && near >= 0 ? deck.consoles[near] : null });
    const goal = !mine || job || jailedRole(me) === 'traitor' || consoles[near]?.broken ? null : nearestFault();
    renderer.draw({ me: mine, goal, bodies: drawn, consoles, dark, blasts, shake, now });
    if (mine) renderer.drawPlan(plan, mine, consoles, now);
    showActions();
  });

  // Along the corridors, not through the walls.
  function nearestFault() {
    const here = Math.floor(mine.y) * WIDTH + Math.floor(mine.x);
    const steps = (i) => {
      if (!ways.has(i)) ways.set(i, distancesTo(deck, deck.consoles[i].spot));
      return ways.get(i)[here];
    };
    const busy = new Set([...bodies.values()].filter((b) => b.seen).map((b) => b.console));
    const open = deck.consoles.map((_, i) => i).filter((i) => state.consoles[i] === '1' && !busy.has(i));
    if (!open.length) return null;
    const best = open.reduce((a, b) => (steps(b) < steps(a) ? b : a));
    // Stay with the last one until another is clearly closer, or the arrow jumps about.
    if (!open.includes(goalAt) || steps(best) < steps(goalAt) - 3) goalAt = best;
    // Point a few steps ahead on the way there.
    const way = (steps(goalAt), ways.get(goalAt));
    let tile = here;
    for (let i = 0; i < 5 && way[tile] > 0; i++) {
      tile = [tile - 1, tile + 1, tile - WIDTH, tile + WIDTH].find((t) => way[t] === way[tile] - 1) ?? tile;
    }
    const near = way[here] <= 5 ? deck.consoles[goalAt] : { x: tile % WIDTH, y: Math.floor(tile / WIDTH) };
    return Math.atan2(near.y + 0.5 - mine.y, near.x + 0.5 - mine.x);
  }

  function move(seconds) {
    for (const [id, body] of bodies) {
      const pull = Math.min(1, seconds * 12);
      body.x += (body.to.x - body.x) * pull;
      body.y += (body.to.y - body.y) * pull;
      body.fade = Math.max(0, Math.min(1, body.fade + (body.seen ? 6 : -4) * seconds));
      if (!body.seen && body.fade === 0) bodies.delete(id);
    }
    if (watching || !mine) return;
    const [hx, hy] = steer();
    if (hx || hy) walk(deck, mine, hx, hy, seconds);
    // The server is always a little behind while walking, so it pulls gently then.
    const off = Math.hypot(server.x - mine.x, server.y - mine.y);
    if (off > 2.5 || zoneAt(deck, mine.x, mine.y) === -2) Object.assign(mine, server);
    else {
      const pull = Math.min(1, seconds * (hx || hy ? 1 : 10));
      mine.x += (server.x - mine.x) * pull;
      mine.y += (server.y - mine.y) * pull;
    }
    if (!job) near = consoleNear(deck, mine);
  }

  const resizing = new ResizeObserver(() => renderer.resize(watching));
  resizing.observe(sea);
  document.fonts?.ready.then(() => { renderer.floor = null; }); // the room names, once more in the right font

  return {
    onMessage(message) {
      switch (message.k) {
        case 'state': return onState(message);
        case 'secret':
          secret = message;
          pauseUntil = performance.now() + (message.pause ?? 0);
          if (state?.phase === 'brief') showPage();
          return;
        case 'ship':
          Object.assign(state, { hull: message.hull, consoles: message.consoles });
          return showShip();
        case 'f': return onFrame(message);
        case 'job':
          if (message.console !== null) return openJob(message.console);
          if (message.done) sound.done();
          return closeJob();
        case 'event': return onEvent(message);
        case 'say':
          says.push(message);
          if (state?.phase === 'talk') addSay(message);
      }
    },
    onRoom(next) {
      room = next;
      if (state && state.phase !== 'shift') showPage();
    },
    destroy() {
      cancelAnimationFrame(frame);
      abort.abort();
      resizing.disconnect();
      sound.close();
    },
  };
}
