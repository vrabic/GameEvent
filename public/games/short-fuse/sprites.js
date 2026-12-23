// Pixel art as text: one letter is one pixel. Everything is 16 pixels wide, like a tile.

const COLORS = {
  K: '#17131f', // outline
  W: '#fff6e0',
  B: '#f3dfae', // paper band
  F: '#c9b48a', // fuse
  S: '#ffd23f', // spark
  O: '#ff7a1a',
  R: '#d8322b',
  // C, L and D are the player's colour, lighter and darker
};

const TOP = [
  '........S.......',
  '.......F........',
  '.......F........',
  '....KKKKKKKK....',
  '...KLLCCCCDDK...',
  '...KLCCCCCCDK...',
];
const BAND = [
  '...KBBBBBBBBK...',
  '...KLCCCCCCDK...',
  '...KBBBBBBBBK...',
  '...KLCCCCCCDK...',
  '....KKKKKKKK....',
];
const FACES = {
  down: ['...KCWWCCWWDK...', '...KCWKCCKWDK...', '...KCWKCCKWDK...', '...KLCCCCCCDK...'],
  right: ['...KLCCWWCWWK...', '...KLCCWKCWKK...', '...KLCCWKCWKK...', '...KLCCCCCCDK...'],
  up: ['...KLCCCCCCDK...', '...KLCCCCCCDK...', '...KLCCCCCCDK...', '...KLCCCCCCDK...'],
};
const FEET = [
  ['....KKK..KKK....'],
  ['....KKK.........'],
  ['.........KKK....'],
];

const KEG = [
  '..........S.....',
  '.........F......',
  '........F.......',
  '....KKKKKKKK....',
  '...KDDDDDDDDK...',
  '..KKKKKKKKKKKK..',
  '..KGGKGGGKGGGK..',
  '.KLCCCCCCCCCCDK.',
  '.KGGGKGGGKGGGGK.',
  '.KGGGKGGGKGGGGK.',
  '.KGGGKGGGKGGGGK.',
  '.KLCCCCCCCCCCDK.',
  '..KGGKGGGKGGGK..',
  '..KGGKGGGKGGGK..',
  '...KKKKKKKKKK...',
];

const CRATE = [
  'kkkkkkkkkkkkkkkk',
  'kaaaaaaaaaaaaaak',
  'kabbbbbbbbbbbbck',
  'kabccccccccccbck',
  'kabkkkkkkkkkcbck',
  'kabaaaaaaaakbbck',
  'kabbbbbbbbkbbbck',
  'kabccccckkbbccck',
  'kabkkkkkbbkkkbck',
  'kabaaakbbaaaabck',
  'kabbkkbbbbbbbbck',
  'kabkbbbccccccbck',
  'kabbbkkkkkkkkbck',
  'kabbbbbbbbbbbbck',
  'kcccccccccccccck',
  'kkkkkkkkkkkkkkkk',
];
const CRATE_COLORS = { k: '#4a2412', a: '#f0ae5b', b: '#cf8238', c: '#98531f' };

const ICONS = {
  b: ['....S...', '...F....', '.KKKKKK.', 'KRRRRRRK', 'KKKKKKKK', 'KRRRRRRK', 'KRRRRRRK', '.KKKKKK.'],
  f: ['...O....', '...OO...', '..OOO.O.', '.OOSOOO.', '.OSSSOO.', 'OOSWSSOO', 'OOSWWSOO', '.OOSSOO.'],
  s: ['.KKKK...', '.KRRK...', '.KRRK...', '.KRRKKK.', '.KRRRRRK', 'WKRRRRRK', '.KKKKKKK', 'WWK.K.K.'],
  k: ['KK......', 'KRK.....', '.KRK....', '.KRRK...', '..KRRRK.', '..KRRRRK', '...KKKK.', 'S.S.S.S.'],
  h: ['KKKKKKKK', 'KWWRRRRK', 'KWWRRRRK', 'KWWRRRRK', 'KRRWWWWK', '.KRWWWK.', '..KRWK..', '...KK...'],
};

function paint(context, rows, x, y, colors) {
  rows.forEach((row, dy) => [...row].forEach((letter, dx) => {
    if (letter === '.') return;
    context.fillStyle = colors[letter];
    context.fillRect(x + dx, y + dy, 1, 1);
  }));
}

function sheet(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  return canvas;
}

/** Mixes a #rrggbb colour with another one. */
export function mix(color, other, share) {
  const parse = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [a, b] = [parse(color), parse(other)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * share).toString(16).padStart(2, '0')).join('')}`;
}

const inColor = (color) => ({ ...COLORS, G: '#3a3348', C: color, L: mix(color, '#ffffff', 0.45), D: mix(color, '#17131f', 0.35) });
const mirrored = (rows) => rows.map((row) => [...row].reverse().join(''));

/** Walking firecracker: frames[direction][step], 16 × 16. Step 0 is standing. */
export function drawPlayer(color) {
  const colors = inColor(color);
  const frames = {};
  for (const [dir, face] of Object.entries(FACES)) {
    frames[dir] = FEET.map((feet) => [...TOP, ...face, ...BAND, ...feet]);
  }
  frames.left = frames.right.map(mirrored);
  return Object.fromEntries(Object.entries(frames).map(([dir, steps]) => [
    dir, steps.map((rows) => sheet(16, 16, (c) => paint(c, rows, 0, 0, colors))),
  ]));
}

/** Powder keg with bands in the owner's colour: normal and glowing. */
export function drawKeg(color) {
  const glow = Object.fromEntries('KGCLDFS'.split('').map((k) => [k, k === 'K' ? '#d8322b' : '#fff6e0']));
  return [inColor(color), glow].map((colors) => sheet(16, 16, (c) => paint(c, KEG, 0, 0, colors)));
}

export function drawIcon(kind) {
  return sheet(8, 8, (c) => paint(c, ICONS[kind], 0, 0, COLORS));
}

/** Tiles that never change with the player: floor (two shades), wall, crate, rubble and power-ups. */
export function drawTiles() {
  const floor = (base, line) => sheet(16, 16, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 16, 16);
    c.fillStyle = line;
    c.fillRect(0, 15, 16, 1);
    c.fillRect(15, 0, 1, 16);
    c.fillRect(3, 4, 2, 1);
    c.fillRect(10, 11, 2, 1);
  });
  const stone = (top, light, front, dark) => sheet(16, 16, (c) => {
    c.fillStyle = '#17131f';
    c.fillRect(0, 0, 16, 16);
    c.fillStyle = light;
    c.fillRect(1, 0, 14, 10);
    c.fillStyle = top;
    c.fillRect(2, 1, 13, 9);
    c.fillStyle = front;
    c.fillRect(1, 11, 14, 4);
    c.fillStyle = dark;
    c.fillRect(1, 14, 14, 1);
    c.fillRect(6, 11, 1, 3);
    c.fillRect(11, 11, 1, 3);
    c.fillRect(11, 7, 2, 1);
    c.fillRect(4, 3, 2, 1);
  });
  const card = (kind) => sheet(16, 16, (c) => {
    c.fillStyle = '#17131f';
    c.fillRect(2, 1, 12, 14);
    c.fillRect(1, 2, 14, 12);
    c.fillStyle = '#ffd23f';
    c.fillRect(2, 2, 12, 12);
    c.fillStyle = '#fff6e0';
    c.fillRect(3, 3, 10, 10);
    c.drawImage(drawIcon(kind), 4, 4);
  });
  return {
    floor: [floor('#2f7f79', '#286d6a'), floor('#2b7671', '#256562')],
    '#': stone('#a9a3c9', '#d6d2ea', '#6c6692', '#4b4570'),
    X: stone('#7d4a4a', '#a86a5c', '#5a3038', '#3d1f2a'),
    '%': sheet(16, 16, (c) => paint(c, CRATE, 0, 0, CRATE_COLORS)),
    ...Object.fromEntries(Object.keys(ICONS).map((kind) => [kind, card(kind)])),
  };
}
