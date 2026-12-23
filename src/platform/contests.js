import { withPlaces } from './evening.js';

const MAX_TEAMS = 8;
const MAX_NAME = 20;
const MIN_PRIVATE = 2; // the score of a single person would give away their private choice

/**
 * Rankings of groups of people, on top of the overall ranking. People pick
 * their own group. If shown is false, nobody else is told who picked what.
 */
const KINDS = [
  { id: 'place', title: 'Locations', teams: [], shown: true },
  { id: 'gender', title: 'Men against women', teams: ['Women', 'Men'], shown: false },
];

export class Contests {
  #choices = new Map(); // person id => { contest id: index of the team }

  constructor() {
    this.list = KINDS.map((kind) => ({ ...kind, on: false }));
  }

  /** The host switches a contest on or off, or changes its teams. */
  set(id, { on, teams }) {
    const contest = this.list.find((c) => c.id === id);
    if (!contest) return false;
    if (Array.isArray(teams)) this.#setTeams(contest, cleanTeams(teams));
    if (typeof on === 'boolean') contest.on = on;
    if (contest.teams.length < 2) contest.on = false;
    return true;
  }

  // Same number of teams: they were renamed. Otherwise people follow the name.
  #setTeams(contest, teams) {
    const before = contest.teams;
    contest.teams = teams;
    if (before.length === teams.length) return;
    for (const choice of this.#choices.values()) {
      const index = teams.indexOf(before[choice[contest.id]]);
      if (index < 0) delete choice[contest.id];
      else choice[contest.id] = index;
    }
  }

  /** team: an index, or null to be in none. */
  choose(personId, id, team) {
    const contest = this.list.find((c) => c.id === id);
    if (!contest || (team !== null && !(Number.isInteger(team) && team >= 0 && team < contest.teams.length))) return false;
    const choice = this.#choices.get(personId) ?? {};
    if (team === null) delete choice[id];
    else choice[id] = team;
    this.#choices.set(personId, choice);
    return true;
  }

  choicesOf(personId) {
    return { ...this.#choices.get(personId) };
  }

  /** What everybody may know about a person's teams. */
  shownFor(personId) {
    const choice = this.#choices.get(personId) ?? {};
    return Object.fromEntries(this.list.filter((c) => c.shown && c.on && c.id in choice).map((c) => [c.id, choice[c.id]]));
  }

  move(from, to) {
    if (this.#choices.has(from)) this.#choices.set(to, this.#choices.get(from));
    this.#choices.delete(from);
  }

  forget(personId) {
    this.#choices.delete(personId);
  }

  /**
   * ranking: the overall ranking. A team counts with the average its people
   * reach per match they played, so that neither the size of a team nor
   * somebody who comes late decides.
   */
  summary(ranking) {
    return this.list.map(({ id, title, on, teams, shown }) => {
      const sums = teams.map((name, team) => ({ team, name, points: 0, played: 0, people: 0 }));
      for (const person of ranking) {
        const sum = sums[this.#choices.get(person.id)?.[id]];
        if (!sum) continue;
        sum.points += person.points;
        sum.played += person.played;
        sum.people++;
      }
      const scored = sums.filter((s) => s.people >= (shown ? 1 : MIN_PRIVATE))
        .map(({ team, name, points, played, people }) => ({ team, name, people, score: Math.round((points / played) * 10) / 10 }))
        .sort((a, b) => b.score - a.score);
      return { id, title, on, teams, shown, standings: on ? withPlaces(scored) : [] };
    });
  }
}

function cleanTeams(teams) {
  const names = [];
  for (const name of teams.slice(0, 50)) {
    if (typeof name !== 'string') continue;
    const clean = [...name.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, MAX_NAME).join('').trim();
    if (clean && !names.some((n) => n.toLowerCase() === clean.toLowerCase())) names.push(clean);
  }
  return names.slice(0, MAX_TEAMS);
}
