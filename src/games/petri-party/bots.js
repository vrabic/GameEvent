import { EAT_RATIO, SPORE_RADIUS, radiusOf } from './dish.js';

const SIGHT = 520;

/** Decide where one bot goes. Called a few times per second. */
export function steerBot(dish, id, random = Math.random) {
  const centre = dish.centreOf(id);
  if (!centre) return;
  const pieces = dish.piecesOf(id);
  const biggest = pieces.reduce((a, b) => (b.mass > a.mass ? b : a));
  const smallest = pieces.reduce((a, b) => (b.mass < a.mass ? b : a));

  let fleeX = 0;
  let fleeY = 0;
  let prey = null;
  let preyValue = 0;
  for (const c of dish.cells) {
    if (c.owner === id || dish.isShielded(c)) continue;
    const dx = c.x - centre.x;
    const dy = c.y - centre.y;
    const distance = Math.hypot(dx, dy) || 1;
    if (c.mass > smallest.mass * EAT_RATIO) {
      const gap = distance - radiusOf(c.mass) - radiusOf(biggest.mass);
      if (gap < 170) {
        const weight = 1 / Math.max(gap, 20);
        fleeX -= (dx / distance) * weight;
        fleeY -= (dy / distance) * weight;
      }
    } else if (biggest.mass > c.mass * EAT_RATIO * 1.1 && distance < SIGHT + radiusOf(biggest.mass)) {
      const value = c.mass / distance;
      if (value > preyValue) { preyValue = value; prey = { cell: c, dx, dy, distance }; }
    }
  }

  if (fleeX || fleeY) {
    // Near the rim, bend the escape inwards instead of pressing against it.
    const rim = Math.hypot(centre.x, centre.y) / dish.radius;
    if (rim > 0.75) {
      const strength = Math.hypot(fleeX, fleeY) * (rim - 0.75) * 4;
      fleeX -= (centre.x / (rim * dish.radius)) * strength;
      fleeY -= (centre.y / (rim * dish.radius)) * strength;
    }
    const length = Math.hypot(fleeX, fleeY) || 1;
    return dish.aim(id, (fleeX / length) * 800, (fleeY / length) * 800);
  }

  if (prey && prey.cell.mass > 6) {
    dish.aim(id, prey.dx, prey.dy);
    const reach = radiusOf(biggest.mass) + 220;
    const stillBigger = biggest.mass / 2 > prey.cell.mass * EAT_RATIO * 1.1;
    if (pieces.length < 3 && stillBigger && prey.distance < reach && random() < 0.4) dish.split(id);
    return;
  }

  // Otherwise graze: nearest food, but big cells keep clear of spores.
  let target = null;
  let nearest = Infinity;
  for (const slot of dish.foodNear(centre.x, centre.y, SIGHT)) {
    const f = dish.food[slot];
    const distance = Math.hypot(f.x - centre.x, f.y - centre.y);
    if (distance >= nearest) continue;
    const risky = biggest.mass > 80
      && dish.spores.some((s) => Math.hypot(s.x - f.x, s.y - f.y) < radiusOf(biggest.mass) + SPORE_RADIUS);
    if (!risky) { nearest = distance; target = f; }
  }
  if (target) {
    // Aim beyond the crumb, so the bot does not slow down in front of it.
    const stretch = (radiusOf(biggest.mass) * 2 + nearest) / (nearest || 1);
    dish.aim(id, (target.x - centre.x) * stretch, (target.y - centre.y) * stretch);
  } else {
    dish.aim(id, -centre.x + (random() - 0.5) * 800, -centre.y + (random() - 0.5) * 800);
  }
}
