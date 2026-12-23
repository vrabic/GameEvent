// What each mini task looks like. A scene is built when its task starts:
//   scene({ box, p, face, tile, watching }) => { draw(at, attempt) }
// box is the empty playing area, face the player's avatar as SVG markup, tile()
// makes a button for a choice, watching is true on a big screen. Everything put
// into the markup below is either a constant or a number from the rules.
import { AIR_MS, SHAPES, fillAt, markerAt } from './tasks.js';

const W = 400;
const H = 280;
const LANE_X = [80, 200, 320];
const LABELS = ['Press me', 'Free coffee', 'Day off', 'Do not press', 'Skip meeting', 'Win now'];

const SHAPE_ART = {
  circle: '<circle cx="50" cy="50" r="38"/>',
  square: '<rect x="14" y="14" width="72" height="72" rx="6"/>',
  triangle: '<path d="M50 10L92 86H8z"/>',
  star: '<path d="M50 6l13 29 32 3-24 21 7 31-28-16-28 16 7-31L5 38l32-3z"/>',
  heart: '<path d="M50 88C-14 46 14 6 50 32 86 6 114 46 50 88z"/>',
  drop: '<path d="M50 6C70 36 82 48 82 62a32 32 0 01-64 0C18 48 30 36 50 6z"/>',
};
const GLYPHS = [
  '<path d="M50 10L82 48H62V90H38V48H18z"/>', // arrow
  '<path d="M24 10h12v80H24zM40 14l42 18-42 20z"/>', // flag
  '<circle cx="50" cy="28" r="18"/><path d="M44 42h12v46H44zM56 66h18v10H56zM56 80h12v8H56z"/>', // key
  '<path d="M50 8a42 42 0 1042 42H50z"/>', // cake with a piece missing
];
const shapeIcon = (i) => `<svg viewBox="0 0 100 100" class="ff-shape" aria-hidden="true">${SHAPE_ART[SHAPES[i]]}</svg>`;
const ARROW = '<svg viewBox="0 0 100 100" class="ff-shape" aria-hidden="true"><path d="M50 12L86 52H64V88H36V52H14z"/></svg>';

const DEFS = `<defs>
  <linearGradient id="ff-orange" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f8d2b0"/><stop offset=".5" stop-color="#f18243"/><stop offset="1" stop-color="#d9753c"/></linearGradient>
  <linearGradient id="ff-blue" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#c9f0fd"/><stop offset=".4" stop-color="#5abee1"/><stop offset="1" stop-color="#007aa5"/></linearGradient>
  <linearGradient id="ff-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity=".06"/></linearGradient>
</defs>`;

function picture(box, content) {
  const frame = document.createElement('div');
  frame.className = 'ff-picture';
  frame.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${DEFS}${content}</svg>`;
  box.append(frame);
  const find = (name) => frame.querySelector(`[data-p="${name}"]`);
  find.all = (name) => [...frame.querySelectorAll(`[data-p="${name}"]`)];
  find.frame = frame;
  return find;
}
const move = (node, x, y, rest = '') => node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) ${rest}`);
const showIf = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
const block = (x, y, w, h, fill, edge, r = 6) =>
  `<rect x="${x}" y="${y + 7}" width="${w}" height="${h}" rx="${r}" fill="${edge}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;

/** Tiles to choose from, in a row or a grid. */
function tiles(box, list, columns, tile, className = '') {
  const grid = document.createElement('div');
  grid.className = `ff-tiles ${className}`;
  grid.style.setProperty('--n', columns);
  const nodes = list.map((content, i) => tile(i, content));
  grid.append(...nodes);
  box.append(grid);
  return nodes;
}
/** Marks the right tile once the task is decided. */
const reveal = (nodes, p, attempt) => {
  if (attempt.outcome !== null) nodes[p.right].classList.add('right');
};

function faller(thing, bottom) {
  return ({ box, p, face, watching }) => {
    const lanes = LANE_X.map((x) => `<path d="M${x - 50} 250L${x - 38} 0h76L${x + 50} 250z" fill="url(#ff-glass)" stroke="#5abee1" stroke-opacity=".4"/>`).join('');
    const things = p.waves.flatMap((wave) => [0, 1, 2].filter((lane) => wave.safe.includes(lane) === (thing === STAR)).map((lane) => ({ lane, at: wave.at })));
    const find = picture(box, `${lanes}${things.map(() => `<g data-p="thing">${thing}</g>`).join('')}
      <g data-p="me">${bottom}<svg x="-27" y="-27" width="54" height="54" viewBox="0 0 64 64">${face}</svg></g>`);
    const nodes = find.all('thing');
    let x = LANE_X[1];
    return {
      draw(at, { s, outcome }) {
        if (watching) s.lane = p.waves.find((wave) => wave.at > at - 60)?.safe[0] ?? s.lane;
        x += (LANE_X[s.lane] - x) * 0.4;
        move(find('me'), x, 222);
        things.forEach((t, i) => {
          const y = 222 - ((t.at - at) / p.fall) * 250;
          const caught = thing === STAR && at > t.at && outcome !== false;
          showIf(nodes[i], y > -30 && y < 300 && !caught);
          move(nodes[i], LANE_X[t.lane], y, `rotate(${(at / 6 + i * 70).toFixed(0)})`);
        });
      },
    };
  };
}
const ROCK = '<path d="M-24-8L-8-25 14-22 26-4 18 20-6 25-25 12z" fill="#7d8791"/><path d="M-24-8L-8-25 14-22 4-6z" fill="#c5cacb"/><circle cx="6" cy="9" r="5" fill="#454c56"/>';
const STAR = '<g transform="scale(.46) translate(-50 -50)" fill="url(#ff-orange)">' + SHAPE_ART.star + '</g>';

function arrowRow({ box, p, tile, watching }) {
  const row = document.createElement('div');
  row.className = 'ff-arrows';
  row.innerHTML = p.shown.map((d) => `<span style="--turn:${d * 90}deg">${ARROW}</span>`).join('');
  box.append(row);
  if (!watching) {
    const pad = document.createElement('div');
    pad.className = 'ff-pad';
    ['Up', 'Right', 'Down', 'Left'].forEach((name, d) => {
      const key = tile(d, ARROW, '', name);
      key.style.setProperty('--turn', `${d * 90}deg`);
      key.style.gridArea = name.toLowerCase();
      pad.append(key);
    });
    box.append(pad);
  }
  return {
    draw(at, { s, outcome }) {
      [...row.children].forEach((node, i) => {
        node.classList.toggle('done', i < s.done);
        node.classList.toggle('next', i === s.done && outcome === null);
        node.classList.toggle('missed', i === s.done && outcome === false);
      });
    },
  };
}

export const SCENES = {
  stop({ box, p }) {
    const x = (v) => 24 + v * 352;
    const find = picture(box, `${block(14, 96, 372, 78, 'rgba(255,255,255,.14)', '#0b3a4b', 16)}
      ${Array.from({ length: 23 }, (_, i) => `<path d="M${24 + i * 16} 160v8" stroke="#8fdcf5" stroke-opacity=".6" stroke-width="2"/>`).join('')}
      <rect x="${x(p.from)}" y="100" width="${p.width * 352}" height="70" rx="8" fill="url(#ff-orange)"/>
      <g data-p="mark"><rect x="-5" y="78" width="10" height="114" rx="5" fill="#fff" stroke="#007aa5" stroke-width="2"/><path d="M-14 62h28L0 80z" fill="#8fdcf5"/></g>`);
    return { draw(at, { s }) { move(find('mark'), x(markerAt(p, s.at ?? at)), 0); } };
  },

  jump({ box, p, face, watching }) {
    const FEET = 214;
    const SPEED = 0.27; // units per ms
    const find = picture(box, `<path d="M0 ${FEET}h400" stroke="#8fdcf5" stroke-width="3"/>
      <g data-p="floor">${Array.from({ length: 13 }, (_, i) => `<path d="M${i * 40} ${FEET + 6}l-22 50" stroke="#5abee1" stroke-opacity=".5" stroke-width="2"/>`).join('')}</g>
      ${p.hurdles.map(() => `<g data-p="hurdle">${block(-11, FEET - 42, 22, 40, 'url(#ff-orange)', '#a9552a')}</g>`).join('')}
      <g data-p="me"><svg x="-28" y="-56" width="56" height="56" viewBox="0 0 64 64">${face}</svg></g>`);
    const hurdles = find.all('hurdle');
    let stopped = null;
    return {
      draw(at, { s, outcome }) {
        if (watching) {
          const taken = p.hurdles.findLast((t) => t - AIR_MS / 2 <= at);
          s.jump = taken === undefined ? null : taken - AIR_MS / 2;
        }
        if (outcome === false) stopped ??= at;
        const now = stopped ?? at;
        const air = s.jump === null ? 0 : Math.max(0, Math.min(1, (now - s.jump) / AIR_MS));
        move(find('me'), 90, FEET - 380 * air * (1 - air), `rotate(${stopped ? 70 : 0})`);
        move(find('floor'), -((now * SPEED) % 40), 0);
        p.hurdles.forEach((t, i) => move(hurdles[i], 90 + (t - now) * SPEED, 0));
      },
    };
  },

  pump({ box, p }) {
    const find = picture(box, `<path data-p="string" stroke="#c5cacb" stroke-width="3" fill="none"/>
      ${block(160, 238, 80, 28, 'url(#ff-blue)', '#0b3a4b')}
      <g data-p="balloon"><path d="M-9 4h18L0-8z" fill="#a9552a"/><ellipse cy="-54" rx="44" ry="52" fill="url(#ff-orange)"/><ellipse cx="-15" cy="-74" rx="9" ry="15" fill="#fff" opacity=".6"/></g>
      <text data-p="left" x="320" y="170" class="ff-big"/>`);
    let size = 0.6;
    let flying = null;
    return {
      draw(at, { s, outcome }) {
        size += (0.6 + (s.count / p.count) * 1.4 - size) * 0.35;
        if (outcome) flying ??= at;
        const up = flying === null ? 0 : ((at - flying) / 24) ** 1.4;
        move(find('balloon'), 200, 236 - up, `scale(${size.toFixed(3)})`);
        find('left').textContent = Math.max(0, p.count - s.count) || '';
      },
    };
  },

  knock({ box, p }) {
    const find = picture(box, `${block(128, 18, 144, 236, 'url(#ff-blue)', '#0b3a4b', 10)}
      <rect x="146" y="36" width="108" height="84" rx="6" fill="#0b3a4b" opacity=".45"/><rect x="146" y="136" width="108" height="100" rx="6" fill="#0b3a4b" opacity=".45"/>
      <circle cx="252" cy="130" r="8" fill="url(#ff-orange)"/>
      <circle data-p="ring" cx="200" cy="104" fill="none" stroke="#f8d2b0" stroke-width="5"/>
      <text data-p="count" x="200" y="108" class="ff-big"/>`);
    let shown = 0;
    let since = -1000;
    return {
      draw(at, { s }) {
        if (s.count !== shown) { shown = s.count; since = at; }
        const age = Math.min(1, (at - since) / 300);
        find('ring').setAttribute('r', (14 + age * 60).toFixed(1));
        find('ring').setAttribute('opacity', (1 - age).toFixed(2));
        find('count').textContent = s.count;
      },
    };
  },

  'hands-off'({ box, p }) {
    const find = picture(box, `<ellipse cx="200" cy="196" rx="150" ry="56" fill="#333942"/><ellipse cx="200" cy="186" rx="150" ry="56" fill="#5b6570"/>
      <g data-p="button"><path d="M84 142v34a116 44 0 00232 0v-34z" fill="#a9552a"/><ellipse cx="200" cy="142" rx="116" ry="44" fill="url(#ff-orange)"/></g>
      <g data-p="label"><rect x="96" y="14" width="208" height="56" rx="12" fill="#fff"/><path d="M186 69h28l-14 18z" fill="#fff"/><text x="200" y="43" class="ff-label">${LABELS[p.label]}</text></g>`);
    return {
      draw(at, { outcome }) {
        move(find('button'), 0, outcome === false ? 22 : 0);
        move(find('label'), 0, Math.sin(at / 130) * 6);
      },
    };
  },

  signal({ box, p }) {
    const find = picture(box, `${block(110, 24, 180, 180, '#333942', '#0b3a4b', 28)}
      <circle data-p="light" cx="200" cy="114" r="68"/><ellipse cx="178" cy="84" rx="18" ry="11" fill="#fff" opacity=".35"/>
      <text data-p="word" x="200" y="246" class="ff-word"/>`);
    return {
      draw(at) {
        const on = at >= p.go;
        const teasing = p.flicker !== null && at >= p.flicker && at < p.flicker + 260;
        find('light').setAttribute('fill', on ? 'url(#ff-blue)' : teasing ? 'url(#ff-orange)' : '#1b2126');
        find('light').classList.toggle('ff-glow', on);
        find('word').textContent = on ? 'Now' : 'Wait';
      },
    };
  },

  pour({ box, p }) {
    const top = 46;
    const tall = 200;
    const y = (level) => top + tall * (1 - level);
    const find = picture(box, `<rect data-p="stream" x="192" y="0" width="16" height="240" fill="#8fdcf5" opacity=".8"/>
      <rect data-p="water" x="122" width="156" fill="url(#ff-blue)"/>
      <rect x="112" y="${y(p.from + p.width)}" width="176" height="${tall * p.width}" fill="#f18243" opacity=".5" stroke="#f8d2b0" stroke-width="2"/>
      <path d="M288 ${y(p.from + p.width / 2)}l24-14v28z" fill="#f18243"/>
      <path d="M116 ${top - 16}v${tall + 22}q0 8 8 8h152q8 0 8-8V${top - 16}" fill="url(#ff-glass)" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`);
    let spilled = null;
    return {
      draw(at, { s, outcome }) {
        if (outcome === false && s.level === undefined) spilled ??= 1;
        const level = Math.min(1, spilled ?? s.level ?? fillAt(p, s, at));
        find('water').setAttribute('y', y(level));
        find('water').setAttribute('height', tall * level);
        showIf(find('stream'), s.from !== null && s.level === undefined && outcome === null);
      },
    };
  },

  dodge: faller(ROCK, ''),
  catch: faller(STAR, '<path d="M-44-6h88l-12 40h-64z" fill="url(#ff-blue)" stroke="#c9f0fd" stroke-width="2"/>'),
  echo: arrowRow,
  opposite: arrowRow,

  odd({ box, p, tile }) {
    const nodes = tiles(box, Array.from({ length: p.count }, (_, i) =>
      `<svg viewBox="0 0 100 100" class="ff-shape" style="transform:rotate(${p.angle + (i === p.right ? p.turn : 0)}deg)" aria-hidden="true">${GLYPHS[p.glyph]}</svg>`), 3, tile);
    return { draw(at, attempt) { reveal(nodes, p, attempt); } };
  },

  extreme({ box, p, tile }) {
    const nodes = tiles(box, p.numbers.map(String), p.numbers.length > 4 ? 3 : 2, tile, 'ff-text');
    return { draw(at, attempt) { reveal(nodes, p, attempt); } };
  },

  sum({ box, p, tile }) {
    const text = document.createElement('p');
    text.className = 'ff-sum';
    text.textContent = p.text;
    box.append(text);
    const nodes = tiles(box, p.answers.map(String), 2, tile, 'ff-text ff-low');
    return { draw(at, attempt) { reveal(nodes, p, attempt); } };
  },

  shape({ box, p, tile }) {
    const sign = document.createElement('div');
    sign.className = 'ff-sign';
    sign.innerHTML = shapeIcon(p.drawn);
    const word = document.createElement('b');
    word.textContent = SHAPES[p.written];
    sign.append(word);
    box.append(sign);
    const nodes = tiles(box, p.answers.map(shapeIcon), 4, tile, 'ff-low');
    return { draw(at, attempt) { reveal(nodes, p, attempt); } };
  },

  letters({ box, p, tile }) {
    const nodes = tiles(box, p.letters, p.letters.length > 4 ? 3 : 2, tile, 'ff-text');
    return { draw(at, { s }) { p.order.forEach((index, i) => nodes[index].classList.toggle('on', i < s.done)); } };
  },

  memory({ box, p, tile }) {
    const ask = document.createElement('p');
    ask.className = 'ff-ask';
    box.append(ask);
    const nodes = tiles(box, p.shapes.map(shapeIcon), p.shapes.length === 4 ? 2 : 3, tile);
    let asked = null;
    return {
      draw(at, attempt) {
        const hidden = at >= p.from;
        if (hidden !== asked) {
          asked = hidden;
          ask.textContent = hidden ? `Where was the ${SHAPES[p.shapes[p.right]]}?` : 'Look closely';
        }
        for (const node of nodes) node.classList.toggle('covered', hidden && attempt.outcome === null);
        reveal(nodes, p, attempt);
      },
    };
  },

  cups({ box, p, tile }) {
    const cup = '<path d="M-46 0l12-84h68l12 84z" fill="#0b3a4b" transform="translate(0 7)"/><path d="M-46 0l12-84h68l12 84z" fill="url(#ff-blue)"/><path d="M-42-26h84l2 12h-88z" fill="#f18243"/>';
    const find = picture(box, `<ellipse cx="200" cy="204" rx="190" ry="34" fill="url(#ff-glass)"/><circle data-p="ball" r="17" cy="184" fill="url(#ff-orange)"/>${[0, 1, 2].map(() => `<g data-p="cup">${cup}</g>`).join('')}`);
    const cups = find.all('cup');
    const nodes = tiles(find.frame, ['', '', ''], 3, tile, 'ff-over');
    return {
      draw(at, attempt) {
        // spots[c]: where cup c stands, after the swaps so far
        const spots = [0, 1, 2];
        const xs = [];
        const now = at - p.show;
        const done = Math.max(0, Math.floor(now / p.each));
        p.swaps.slice(0, done).forEach(([a, b]) => spots.forEach((spot, c) => { spots[c] = spot === a ? b : spot === b ? a : spot; }));
        const pair = now > 0 ? p.swaps[done] : undefined;
        const share = pair ? (now % p.each) / p.each : 0;
        const eased = share * share * (3 - 2 * share);
        const over = attempt.outcome !== null;
        cups.forEach((node, c) => {
          const spot = spots[c];
          const to = pair?.includes(spot) ? pair[0] + pair[1] - spot : spot;
          xs[c] = LANE_X[spot] + (LANE_X[to] - LANE_X[spot]) * eased;
          const lifted = c === p.start ? (over ? 1 : Math.max(0, Math.min(1, (p.show - 100 - at) / 200))) : 0;
          move(node, xs[c], 200 - lifted * 74 + (to === spot ? 0 : Math.sin(share * Math.PI) * (to > spot ? 22 : -22)));
        });
        move(find('ball'), xs[p.start], 0);
        showIf(find('ball'), over || at < p.show);
        for (const node of nodes) node.classList.toggle('waiting', at < p.from);
        if (over) nodes[p.right].classList.add('right');
      },
    };
  },

  count({ box, p, tile }) {
    picture(box, p.things.map(([shape, spot, dx, dy]) => {
      const x = 34 + (spot % 6) * 66 + dx;
      const y = 36 + Math.floor(spot / 6) * 69 + dy;
      return `<g transform="translate(${x} ${y}) rotate(${dx}) scale(.46) translate(-50 -50)" fill="${(spot + shape) % 2 ? 'url(#ff-blue)' : 'url(#ff-orange)'}">${SHAPE_ART[SHAPES[shape]]}</g>`;
    }).join(''));
    const nodes = tiles(box, p.answers.map(String), 4, tile, 'ff-text ff-low');
    return { draw(at, attempt) { reveal(nodes, p, attempt); } };
  },

  wires({ box, p, tile }) {
    const n = p.ends.length;
    const y = (i) => (H / n) * (i + 0.5);
    const paths = p.ends.map((end, i) => {
      const [a, b] = p.bends[i];
      const mid = 30 + a * (H - 60);
      return `M70 ${y(i)}C130 ${y(i)} 130 ${mid} 200 ${mid + (b - 0.5) * 30}S270 ${y(end)} 336 ${y(end)}`;
    });
    const find = picture(box, `${paths.map((d) => `<path d="${d}" fill="none" stroke="#0f1317" stroke-width="15"/><path data-p="wire" d="${d}" fill="none" stroke="#8fdcf5" stroke-width="7" stroke-linecap="round"/>`).join('')}
      ${p.ends.map((_, i) => `<circle cx="352" cy="${y(i)}" r="21" fill="${i === p.lamp ? 'url(#ff-orange)' : '#333942'}" stroke="#c5cacb" stroke-width="3" class="${i === p.lamp ? 'ff-glow' : ''}"/>`).join('')}`);
    const wires = find.all('wire');
    const nodes = tiles(find.frame, p.ends.map(() => '<i class="ff-plug"></i>'), 1, tile, 'ff-plugs');
    return {
      draw(at, attempt) {
        if (attempt.outcome !== null) wires[p.right].setAttribute('stroke', '#f18243');
        reveal(nodes, p, attempt);
      },
    };
  },

  switches({ box, p, tile }) {
    const lamp = '<svg viewBox="0 0 100 100" class="ff-shape" aria-hidden="true"><path d="M50 8a32 32 0 00-17 59v9h34v-9A32 32 0 0050 8zM35 81h30v7H35zM42 91h16v5H42z"/></svg>';
    const nodes = tiles(box, p.on.map(() => lamp), 3, tile, 'ff-lamps');
    return { draw(at, { s }) { nodes.forEach((node, i) => node.classList.toggle('on', s.on[i])); } };
  },
};
