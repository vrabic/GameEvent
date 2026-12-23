const FIRST = 100;
const LAST = 10;

/** Adds the place to each entry, best first. Equal scores share a place. */
export function withPlaces(standings) {
  let place = 1;
  return standings.map((entry, i) => {
    if (i > 0 && entry.score !== standings[i - 1].score) place = i + 1;
    return { ...entry, place };
  });
}

/**
 * Points for one match: 100 for the first place, 10 for the last, evenly
 * spread in between. Only the place counts, so that a game with large scores
 * is not worth more than one with small scores.
 */
export function pointsFor(place, count) {
  if (count < 2) return FIRST;
  return Math.round(FIRST - ((FIRST - LAST) * (place - 1)) / (count - 1));
}

/** The ranking across all matches that a room has played. */
export class Evening {
  #people = new Map();
  matches = 0;

  /**
   * results: [{ id, bot, name, color, avatar, points, place }], best first.
   * Bots take places but are not ranked.
   */
  add(results) {
    if (results.every((r) => r.bot)) return;
    this.matches++;
    const before = new Map(this.ranking().map((p) => [p.id, p.place]));
    for (const p of this.#people.values()) { p.gained = 0; p.was = before.get(p.id); }
    for (const { id, bot, name, color, avatar, points, place } of results) {
      if (bot) continue;
      const p = this.#people.get(id) ?? { id, points: 0, wins: 0, played: 0, was: null };
      Object.assign(p, { name, color, avatar, gained: points });
      p.points += points;
      p.played++;
      if (place === 1) p.wins++;
      this.#people.set(id, p);
    }
  }

  has(id) {
    return this.#people.has(id);
  }

  /** Somebody came back under a new id. */
  move(from, to) {
    const p = this.#people.get(from);
    if (!p) return;
    this.#people.delete(from);
    this.#people.set(to, { ...p, id: to });
  }

  /** Points decide, then the number of wins. */
  ranking() {
    const sorted = [...this.#people.values()].sort((a, b) => b.points - a.points || b.wins - a.wins);
    return sorted.map((p) => ({
      ...p,
      place: 1 + sorted.findIndex((o) => o.points === p.points && o.wins === p.wins),
    }));
  }
}
