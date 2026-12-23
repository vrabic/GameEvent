import { DIRS } from './arena.js';

// A simple opponent for practice rounds and tests: heads for the nearest food
// and steers away from walls, bodies and dead ends.
export function chooseTurn(game, id) {
  const snake = game.snakes.get(id);
  if (!snake?.alive) return null;
  const [x, y] = game.xy(snake.body[0]);
  const taken = game.occupied();
  const free = (cx, cy) =>
    cx >= 0 && cy >= 0 && cx < game.width && cy < game.height && !taken.has(game.cell(cx, cy));

  let target = null;
  let nearest = Infinity;
  for (const [cell, kind] of game.food) {
    const [fx, fy] = game.xy(cell);
    const distance = Math.abs(fx - x) + Math.abs(fy - y) - (kind === 'golden' ? 10 : 0);
    if (distance < nearest) [nearest, target] = [distance, [fx, fy]];
  }

  let best = null;
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    const nx = x + dx;
    const ny = y + dy;
    if (!free(nx, ny)) continue;
    const exits = Object.values(DIRS).filter(([ex, ey]) => free(nx + ex, ny + ey)).length;
    const distance = target ? Math.abs(target[0] - nx) + Math.abs(target[1] - ny) : 0;
    const cost = distance + [100, 6, 1, 0][Math.min(exits, 3)] + (dir === snake.dir ? 0 : 0.5);
    if (!best || cost < best.cost) best = { dir, cost };
  }
  return best && best.dir !== snake.dir ? best.dir : null;
}
