// The browser's copy of the arena: start from state(), then apply each tick.

const FOOD_KINDS = { 1: 'food', 2: 'golden' };

export function createModel(state) {
  return {
    width: state.width,
    height: state.height,
    phase: state.phase,
    secondsLeft: state.secondsLeft,
    food: new Map(state.food.map(([cell, code]) => [cell, FOOD_KINDS[code]])),
    snakes: new Map(state.snakes.map((s) => [s.id, { id: s.id, score: s.score, body: [...s.body] }])),
    standings: state.standings,
    tickMs: state.tickMs,
    respawnSeconds: state.respawnSeconds,
    knockout: state.knockout,
    round: state.round,
    inset: state.inset,
    winner: state.winner,
  };
}

// Follows the order in which the engine changes things within one tick.
export function applyDelta(model, delta) {
  model.phase = delta.phase;
  model.secondsLeft = delta.secondsLeft;
  model.inset = delta.inset ?? 0;
  model.winner = delta.winner ?? null;
  for (const id of delta.left ?? []) model.snakes.delete(id);
  for (const id of delta.joined ?? []) model.snakes.set(id, { id, score: 0, body: [] });
  for (const { id } of delta.crashed ?? []) {
    const snake = model.snakes.get(id);
    if (snake) snake.body = [];
  }
  for (const [id, cell, grew] of delta.moved ?? []) {
    const snake = model.snakes.get(id);
    if (!snake) continue;
    snake.body.unshift(cell);
    if (!grew) snake.body.pop();
  }
  for (const [id, body] of delta.spawned ?? []) {
    model.snakes.get(id).body = [...body];
  }
  for (const [id, score] of delta.scores ?? []) {
    const snake = model.snakes.get(id);
    if (snake) snake.score = score;
  }
  for (const [cell, code] of delta.food ?? []) {
    if (code) model.food.set(cell, FOOD_KINDS[code]);
    else model.food.delete(cell);
  }
  if (delta.standings) model.standings = delta.standings;
  return model;
}
