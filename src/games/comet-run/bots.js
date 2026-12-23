import { DX, DY } from './arena.js';

const LOOKAHEAD = 5;
const ROOM_LIMIT = 260; // cells to explore before a direction counts as "open enough"

/** Steer one bot. Called once per tick, before the arena moves. */
export function steerBot(arena, index, random = Math.random) {
  const r = arena.riders[index];
  if (!r.alive || r.turns.length) return;

  const ahead = freeAhead(arena, r, r.dir);
  const wander = random() < 0.035;
  if (ahead >= LOOKAHEAD && !wander) {
    if (ahead > 25 && random() < 0.004) arena.boost(index);
    return;
  }

  let best = r.dir;
  let bestScore = -1;
  for (const dir of [r.dir, (r.dir + 1) % 4, (r.dir + 3) % 4]) {
    const reach = freeAhead(arena, r, dir);
    if (reach === 0) continue;
    const score = openCells(arena, r.x + DX[dir], r.y + DY[dir]) * 10 + Math.min(reach, 30) + random() * 12;
    if (score > bestScore) { bestScore = score; best = dir; }
  }
  if (best !== r.dir) arena.turn(index, best);
}

function freeAhead(arena, r, dir) {
  let n = 0;
  while (n < 40 && arena.isFree(r.x + DX[dir] * (n + 1), r.y + DY[dir] * (n + 1))) n++;
  return n;
}

function openCells(arena, x, y) {
  const seen = new Set([y * arena.w + x]);
  const queue = [[x, y]];
  for (let i = 0; i < queue.length && queue.length < ROOM_LIMIT; i++) {
    const [cx, cy] = queue[i];
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX[d];
      const ny = cy + DY[d];
      const key = ny * arena.w + nx;
      if (!seen.has(key) && arena.isFree(nx, ny)) { seen.add(key); queue.push([nx, ny]); }
    }
  }
  return Math.min(queue.length, ROOM_LIMIT);
}
