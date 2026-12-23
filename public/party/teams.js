const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const HOW_TEAMS_COUNT = 'A team counts with the average points of its people per match, so large and small teams have the same chance.';

/** The standings of one contest as bars. mine: index of this player's team. */
export function teamRanking(contest, mine) {
  const root = el('ol', 'pt-teams');
  root.append(...contest.standings.map((t) => {
    const row = el('li');
    row.classList.toggle('me', t.team === mine);
    row.classList.toggle('first', t.place === 1);
    row.style.setProperty('--w', `${t.score}%`); // an average is at most 100
    row.append(
      el('span', 'pt-place', t.place),
      el('b', 'pt-name', t.name),
      el('small', '', t.people === 1 ? '1 person' : `${t.people} people`),
      el('span', 'pt-points', t.score.toFixed(1)),
    );
    return row;
  }));
  return root;
}

const QUESTIONS = { place: 'Where are you playing?', gender: 'Men against women: who do you play for?' };

/** Lets a player pick their team in every contest that is on. */
export function createTeamChoice({ onChoose }) {
  const root = el('div', 'pt-choices');
  let built = '';
  let inputs = [];
  return {
    root,
    update(contests, teams) {
      const key = JSON.stringify(contests.map((c) => [c.id, c.teams]));
      if (key !== built) {
        built = key;
        inputs = [];
        root.replaceChildren(...contests.map((contest) => {
          const field = el('fieldset', 'pt-choice');
          field.append(el('legend', '', QUESTIONS[contest.id] ?? contest.title));
          const options = contest.teams.map((name, team) => [name, team]);
          if (!contest.shown) options.push(['I’d rather not say', null]);
          const chips = el('div', 'pt-chips');
          for (const [name, team] of options) {
            const label = el('label');
            const input = el('input');
            input.type = 'radio';
            input.name = `pt-team-${contest.id}`;
            input.addEventListener('change', () => onChoose(contest, team));
            label.append(input, el('span', '', name));
            chips.append(label);
            inputs.push({ input, id: contest.id, team });
          }
          field.append(chips);
          if (!contest.shown) field.append(el('small', '', 'Your choice is not shown to the others, only the average of each team.'));
          return field;
        }));
      }
      for (const { input, id, team } of inputs) input.checked = (teams[id] ?? null) === team;
    },
  };
}

/** The host's switches. Built once, so that typing is never interrupted. */
export function createContestSetup({ onChange, remembered }) {
  const root = el('div', 'pt-setup');
  root.append(el('p', '', HOW_TEAMS_COUNT));
  const rows = new Map();
  const parse = (text) => text.split(',').map((name) => name.trim()).filter(Boolean);
  function build(contest) {
    const row = el('div', 'pt-setup-row');
    const names = el('input');
    names.id = `pt-teams-${contest.id}`;
    names.maxLength = 180;
    names.autocomplete = 'off';
    names.value = contest.teams.join(', ') || (contest.id === 'place' ? remembered() : '');
    const label = el('label', '', `${contest.title}: team names, separated by commas`);
    label.htmlFor = names.id;
    const button = el('button', 'pt-button');
    button.type = 'button';
    const problem = el('p', 'pt-error');
    problem.setAttribute('role', 'alert');
    const send = (on) => {
      const teams = parse(names.value);
      problem.textContent = on && teams.length < 2 ? 'Enter at least two teams.' : '';
      if (!problem.textContent) onChange(contest, { on, teams });
    };
    const state = { names, button, on: contest.on };
    button.addEventListener('click', () => send(!state.on));
    names.addEventListener('change', () => { if (state.on) send(true); });
    row.append(label, names, button, problem);
    root.append(row);
    return state;
  }
  return {
    root,
    update(contests) {
      for (const contest of contests) {
        if (!rows.has(contest.id)) rows.set(contest.id, build(contest));
        const row = rows.get(contest.id);
        row.on = contest.on;
        row.button.textContent = contest.on ? 'Switch off' : 'Switch on';
        row.button.setAttribute('aria-label', `${row.button.textContent}: ${contest.title}`);
        if (contest.teams.length && document.activeElement !== row.names) row.names.value = contest.teams.join(', ');
      }
    },
  };
}
