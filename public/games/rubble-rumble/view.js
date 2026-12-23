import { colorOf } from '../../palette.js';
import { Controls } from './controls.js';
import { Model } from './model.js';
import { TICK_RATE } from './physics.js';
import { PICKUPS, Renderer } from './render.js';
import { Sound } from './sound.js';
import { styles } from './styles.js';

const FEED_MS = 4500;

const el = (tag, className, ...children) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
};

export const view = {
  about: 'Fly through a field of rubble, shoot rocks and each other, and grab what the rocks leave behind. The arena has no edges: what leaves on the right comes back on the left.',
  scoring: '100 points for a ship. Rocks give 10, 20 or 30, the small ones most.',
  options: [{ key: 'minutes', label: 'Minutes', values: [2, 3, 5] }],

  createView({ root, me, room, send }) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const model = new Model(me, send);
    const sound = new Sound();
    let people = new Map();
    const learn = (r) => { people = new Map(r.players.map((p) => [p.id, p])); };
    learn(room);
    const person = (id) => {
      const p = people.get(id);
      return { name: id === me ? 'You' : p?.name ?? 'Player', color: colorOf(p?.color ?? 0) };
    };

    const style = el('style');
    style.textContent = styles;
    const field = el('canvas', 'field');
    const map = el('canvas', 'map glass');
    const rank = el('ol', 'rank glass');
    const top = el('div', 'top');
    const feed = el('div', 'feed');
    const note = el('div', 'note');
    const knob = el('i');
    const stick = el('div', 'stick glass', knob);
    const fire = el('div', 'fire', 'Fire');
    const mute = el('button', 'mute glass');
    mute.type = 'button';
    const labelMute = () => { mute.textContent = sound.muted ? 'Sound off' : 'Sound on'; };
    labelMute();
    const box = el('div', 'rr', style, field, rank, top, feed, note, map, stick, fire, mute);
    const watching = me === null;
    if (watching) box.classList.add('watching');
    else if (matchMedia('(pointer: coarse)').matches) box.classList.add('touch');
    root.append(box);

    mute.addEventListener('click', () => { sound.wake(); sound.toggle(); labelMute(); mute.blur(); });
    const renderer = new Renderer(field, map, model, person, calm);
    const controls = watching ? null : new Controls({ area: field, stick, knob, fire, onFirst: () => sound.wake() });
    const touched = (e) => { if (!watching && e.pointerType === 'touch') box.classList.add('touch'); };
    box.addEventListener('pointerdown', touched);
    const resizer = new ResizeObserver(() => renderer.resize());
    resizer.observe(box);

    const tell = (text, mine) => {
      const line = el('div', mine ? 'me' : '', text);
      feed.prepend(line);
      while (feed.children.length > 5) feed.lastChild.remove();
      setTimeout(() => line.remove(), FEED_MS);
    };

    /** 1 for something right here, 0 for something far away. */
    const near = (x, y) => {
      if (!renderer.w) return 0;
      const [sx, sy] = renderer.place({ x, y });
      return Math.max(0, 1 - Math.hypot(sx - renderer.w / 2, sy - renderer.h / 2) / Math.max(renderer.w, renderer.h) / 0.8);
    };
    let killer = 0;
    const happen = ([what, ...a]) => {
      if (what === 'rock') {
        renderer.explode({ x: a[0], y: a[1] }, '#5abee1', a[2]);
        sound.boom(a[2], near(a[0], a[1]) * 0.7);
      } else if (what === 'die') {
        const [id, by, x, y] = a;
        renderer.explode({ x, y }, person(id).color, 4);
        sound.boom(4, id === me ? 1 : near(x, y));
        if (id === me) { renderer.shake = 14; killer = by; }
        const victim = id === me ? 'you' : person(id).name;
        tell(by ? `${person(by).name} got ${victim}` : `${person(id).name} crashed`, by === me || id === me);
        if (by === me) sound.tone(420, 980, 0.18, 0.4);
      } else if (what === 'get' && a[0] === me) {
        tell(`${PICKUPS[a[1]].name} picked up`, true);
        sound.tone(520, 1240, 0.25, 0.4, 'triangle');
      } else if (what === 'block' && a[0] === me) {
        sound.tone(300, 90, 0.25, 0.5, 'sawtooth');
      }
    };

    const say = (title = '', ...lines) => {
      const key = [title, ...lines].join('\n');
      if (note.dataset.key === key) return;
      note.dataset.key = key;
      note.replaceChildren(...(title ? [el('strong', '', title), ...lines.map((l) => el('p', '', l))] : []));
    };
    const controlsHint = () => (box.classList.contains('touch')
      ? 'Left thumb steers and flies, right thumb fires.'
      : 'Left and right turn, up flies, space fires. A, D and W work too.');

    let rankKey = '';
    const drawHud = () => {
      const left = model.secondsLeft();
      const ranking = model.ranking();
      const mine = model.ships.get(me);
      if (model.phase === 'ready') {
        top.textContent = '';
        say(String(Math.max(1, Math.ceil(left))), watching ? 'Get ready' : controlsHint());
      } else if (model.phase === 'play') {
        const s = Math.ceil(left);
        top.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        top.classList.toggle('hot', s <= 10);
        if (mine && !mine.alive) {
          const back = Math.max(1, Math.ceil((mine.backAt - model.clock) / TICK_RATE));
          say(killer ? `${person(killer).name} got you` : 'You crashed', `Back in ${back}`);
        } else say();
      } else {
        top.textContent = '0:00';
        const best = ranking.filter((r) => r.score === ranking[0]?.score);
        const won = best.some((r) => r.id === me);
        const points = `${best[0]?.score ?? 0} points`;
        if (best.length > 1) say('It’s a draw', `${best.length} players have ${points}`);
        else if (best.length) say(won ? 'You win' : `${person(best[0].id).name} wins`, points);
      }

      const places = box.classList.contains('touch') || box.clientWidth < 700 ? 3 : 8;
      const rows = ranking.map((r) => ({ ...r, place: 1 + ranking.filter((o) => o.score > r.score).length }));
      const own = rows.findIndex((r) => r.id === me);
      const shown = rows.slice(0, places);
      if (own >= places) shown[places - 1] = rows[own];
      const key = shown.map((r) => `${r.id}:${r.score}:${r.place}:${person(r.id).name}`).join();
      if (key === rankKey) return;
      rankKey = key;
      rank.replaceChildren(...shown.map((r) => {
        const { name, color } = person(r.id);
        const dot = el('i');
        dot.style.background = color;
        return el('li', r.id === me ? 'me' : '', String(r.place), dot, el('span', '', name), el('b', '', String(r.score)));
      }));
    };

    let last = performance.now();
    let hudAt = 0;
    let frame;
    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!model.ready) return;
      model.advance(dt, controls?.read(model.ships.get(me)?.a ?? 0));
      renderer.draw(dt, now);
      if (now - hudAt > 100) { hudAt = now; drawHud(); }
    };
    frame = requestAnimationFrame(loop);

    return {
      onMessage(message) {
        for (const event of model.receive(message)) happen(event);
        for (const [, x, y, , , , owner] of message.k === 'tick' ? message.shots ?? [] : []) {
          sound.tone(owner === me ? 880 : 620, owner === me ? 220 : 160, 0.11, owner === me ? 0.28 : near(x, y) * 0.16);
        }
      },
      onRoom: learn,
      destroy() {
        cancelAnimationFrame(frame);
        resizer.disconnect();
        controls?.destroy();
        sound.close();
        box.remove();
      },
    };
  },
};
