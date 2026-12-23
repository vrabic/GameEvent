const NAMES = ['Orange', 'Mint', 'Blue', 'Violet'];

/**
 * Who pulls with whom. With locations, everybody pulls for the one they picked
 * in the lobby. People without one, and bots, fill up the smallest crews.
 * Returns { names, crewOf: Map of player id => index, places: Map of location => index }
 */
export function makeCrews(players, { crews, locations }, random) {
  if (crews === 'by location' && locations) {
    const picked = new Set(players.map((p) => p.teams?.place).filter((i) => i in locations));
    let spare = players.filter((p) => p.bot).length;
    // Bots stand in for a location that nobody picked.
    const used = locations.map((_, i) => i).filter((i) => picked.has(i) || spare-- > 0);
    if (used.length > 1) {
      const places = new Map(used.map((place, crew) => [place, crew]));
      return { names: used.map((i) => locations[i]), places, crewOf: fill(players, used.length, places, random) };
    }
  }
  const wanted = Number.isInteger(crews) ? crews : players.length < 6 ? 2 : players.length < 8 ? 3 : 4;
  const count = Math.max(2, Math.min(wanted, players.length));
  return { names: NAMES.slice(0, count), places: new Map(), crewOf: fill(players, count, new Map(), random) };
}

function fill(players, count, places, random) {
  const crewOf = new Map();
  const sizes = Array(count).fill(0);
  const seat = (player, crew) => { crewOf.set(player.id, crew); sizes[crew]++; };
  const free = [];
  for (const p of players) {
    if (places.has(p.teams?.place)) seat(p, places.get(p.teams.place));
    else free.push([p.bot ? 1 : 0, random(), p]);
  }
  free.sort((a, b) => a[0] - b[0] || a[1] - b[1]); // people first, so that they spread evenly
  for (const [, , p] of free) seat(p, sizes.indexOf(Math.min(...sizes)));
  return crewOf;
}
