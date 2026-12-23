// The rules both halves share. Every browser replays the drops of all players
// with these functions, so they must give the same result everywhere.
export const TICK_RATE = 20;
export const secs = (s) => Math.round(s * TICK_RATE);

export const W = 9;
export const HIDDEN = 3; // rows above the visible field, where a block comes in
export const H = 16 + HIDDEN;

export const COUNTDOWN = secs(3);
export const WARNING = secs(2.5); // from being sent until ballast may land
export const MOST_AT_ONCE = 10; // cells of ballast that land together
export const RAIN_START = COUNTDOWN + secs(75); // from then on ballast falls on everybody
export const RAIN_EVERY = secs(5);
export const HAUNT_EVERY = secs(8); // how often somebody who is out may drop a block

export const BALLAST = 14; // takes a full row to crack
export const CRACKED = 15; // and another one to go away

// Blocks of one to five cells. `often` is how many of them are in the bag.
export const BLOCKS = [
  null, // 0 is an empty cell
  { often: 1, cells: ['#'] },
  { often: 1, cells: ['##', '..'] },
  { often: 2, cells: ['...', '###', '...'] },
  { often: 3, cells: ['#.', '##'] },
  { often: 1, cells: ['##.', '##.', '#..'] },
  { often: 1, cells: ['.##', '.##', '..#'] },
  { often: 1, cells: ['#.#', '###', '...'] },
  { often: 1, cells: ['#..', '#..', '###'] },
  { often: 1, cells: ['#..', '##.', '.##'] },
].map((block) => block && { ...block, turns: turnsOf(block.cells) });

/** The four rotations of a block, each as a list of [x, y]. */
function turnsOf(rows) {
  const size = rows.length;
  let cells = rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [[x, y]] : [])));
  return [0, 1, 2, 3].map(() => {
    const now = cells;
    cells = cells.map(([x, y]) => [size - 1 - y, x]);
    return now;
  });
}

export const kindOf = (cell) => cell & 15;

export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The order of blocks, the same for everybody in a round. */
export function createSequence(seed) {
  const random = randomFrom(seed);
  const kinds = [];
  return (n) => {
    while (kinds.length <= n) {
      const bag = BLOCKS.flatMap((block, kind) => Array(block?.often ?? 0).fill(kind));
      while (bag.length) kinds.push(...bag.splice(Math.floor(random() * bag.length), 1));
    }
    return kinds[n];
  };
}

export const spawnOf = (kind) => {
  const cells = BLOCKS[kind].turns[0];
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  return { turn: 0, x: Math.floor((W - 1 - Math.min(...xs) - Math.max(...xs) + 1) / 2), y: HIDDEN - 1 - Math.max(...ys) };
};

/** Ticks a block needs to fall by one row. */
export const fallTicks = (time) => Math.max(2.4, 16 * 0.988 ** (Math.max(0, time - COUNTDOWN) / TICK_RATE));

export const createBoard = (from) => ({ cells: from ? [...from.cells] : Array(W * H).fill(0), next: from?.next ?? 1 });

/** Cells above the field count as free, so that turning there is possible. */
export function fits(board, kind, turn, x, y) {
  return BLOCKS[kind].turns[turn].every(([dx, dy]) => {
    const [cx, cy] = [x + dx, y + dy];
    return cx >= 0 && cx < W && cy < H && (cy < 0 || board.cells[cy * W + cx] === 0);
  });
}

/** Where a block comes to rest from this place. If something landed there first, it goes on top of that. */
export function restRow(board, kind, turn, x, y) {
  while (!fits(board, kind, turn, x, y)) if (--y < -4) return null;
  while (fits(board, kind, turn, x, y + 1)) y++;
  return y;
}

/**
 * Puts a block down and clears what is full. Returns what happened:
 * steps for the picture, rows cleared, and power, the ballast it is worth.
 */
export function place(board, kind, turn, x, y) {
  const mark = board.next++ * 16 + kind;
  const at = [];
  for (const [dx, dy] of BLOCKS[kind].turns[turn]) {
    if (y + dy < 0) continue;
    const i = (y + dy) * W + x + dx;
    board.cells[i] = mark;
    at.push(i);
  }
  return resolve(board, [{ type: 'place', at, cells: [...board.cells] }]);
}

/** Ballast falls onto the given columns, one cell each time a column is named. */
export function dropBallast(board, columns) {
  const drops = [];
  for (const x of columns) {
    let y = -1;
    while (y + 1 < H && board.cells[(y + 1) * W + x] === 0) y++;
    if (y < 0) continue;
    board.cells[y * W + x] = board.next++ * 16 + BALLAST;
    drops.push([y * W + x, y + 1]);
  }
  return resolve(board, [{ type: 'ballast', drops, cells: [...board.cells] }]);
}

// A row of nothing but ballast stays for good.
const isFull = (row) => row.every(Boolean) && row.some((cell) => kindOf(cell) !== BALLAST);

function resolve(board, steps) {
  let rows = 0;
  let power = 0;
  let chain = 0;
  for (;;) {
    const full = [];
    for (let y = 0; y < H; y++) if (isFull(board.cells.slice(y * W, y * W + W))) full.push(y);
    if (!full.length) return { steps, rows, power, chain };
    chain++;
    rows += full.length;
    let own = 0;
    for (const y of full) {
      for (let i = y * W; i < y * W + W; i++) {
        const kind = kindOf(board.cells[i]);
        if (kind < BALLAST) own++;
        board.cells[i] = kind === BALLAST ? board.cells[i] + 1 : 0; // cracks, and stays
      }
    }
    power += (Math.floor(own / 3) + (full.length - 1) * 2) * chain;
    steps.push({ type: 'clear', rows: full, chain, cells: [...board.cells] });
    const drops = settle(board);
    if (drops.length) steps.push({ type: 'fall', drops, cells: [...board.cells] });
  }
}

/** Everything that no longer rests on something falls, one connected piece at a time. */
function settle(board) {
  const { cells } = board;
  const piece = Array(cells.length).fill(-1);
  const pieces = [];
  cells.forEach((cell, start) => {
    if (!cell || piece[start] >= 0) return;
    const members = [start];
    piece[start] = pieces.length;
    for (const i of members) { // grows while it is walked
      const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < cells.length && cells[j] === cell && piece[j] < 0) { piece[j] = pieces.length; members.push(j); }
      }
    }
    // Parts of a cut block are pieces of their own from now on.
    pieces.push({ mark: board.next++ * 16 + kindOf(cell), members, fallen: 0 });
  });
  for (const { mark, members } of pieces) for (const i of members) cells[i] = mark;

  for (;;) {
    const held = new Set();
    for (let grew = true; grew;) {
      grew = false;
      pieces.forEach(({ members }, p) => {
        if (held.has(p)) return;
        if (members.some((i) => i + W >= cells.length || (piece[i + W] >= 0 && piece[i + W] !== p && held.has(piece[i + W])))) {
          held.add(p);
          grew = true;
        }
      });
    }
    if (held.size === pieces.length) break;
    const loose = pieces.map((_, p) => p).filter((p) => !held.has(p));
    for (const p of loose) for (const i of pieces[p].members) { cells[i] = 0; piece[i] = -1; }
    for (const p of loose) {
      pieces[p].members = pieces[p].members.map((i) => i + W);
      pieces[p].fallen++;
      for (const i of pieces[p].members) { cells[i] = pieces[p].mark; piece[i] = p; }
    }
  }
  return pieces.flatMap(({ members, fallen }) => (fallen ? members.map((i) => [i, fallen]) : []));
}
