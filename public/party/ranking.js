import { avatarNode } from './avatars.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const HOW_POINTS_WORK = 'Every match counts the same: 100 points for first place, 10 for last, evenly spread in between.';

/** "Ana", "Ana and Ben", "Ana, Ben and Cem", "Ana, Ben and 4 others" */
export function listNames(names, max = 3) {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > max) return `${names.slice(0, max - 1).join(', ')} and ${names.length - max + 1} others`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function movement({ was, place }) {
  if (!was || was === place) return el('span', 'pt-move');
  const up = was > place;
  const node = el('span', `pt-move ${up ? 'up' : 'down'}`, `${up ? '▲' : '▼'}${Math.abs(was - place)}`);
  node.setAttribute('aria-label', `${up ? 'up' : 'down'} ${Math.abs(was - place)}`);
  return node;
}

/** Rows of the ranking, best first. entries: evening.ranking, or a part of it. */
export function rankingList(entries, { colorOf, me = null }) {
  const root = el('ol', 'pt-ranking');
  root.style.setProperty('--rows', entries.length > 8 ? Math.ceil(entries.length / 2) : Math.max(1, entries.length));
  root.classList.toggle('two', entries.length > 8);
  root.append(...entries.map((p, i) => {
    const row = el('li');
    row.style.setProperty('--n', i);
    row.classList.toggle('me', p.id === me);
    row.classList.toggle('away', !p.online);
    row.append(
      el('span', 'pt-place', p.place),
      avatarNode(p.avatar, colorOf(p.color)),
      el('span', 'pt-name', p.name),
      movement(p),
      el('span', 'pt-gain', p.gained ? `+${p.gained}` : ''),
      el('span', 'pt-points', p.points),
    );
    return row;
  }));
  return root;
}

/**
 * The first three on steps: second, first, third.
 * entries: at least one, best first, each with a place and a text for below the name.
 */
export function podium(entries, { colorOf }) {
  const root = el('ol', 'pt-podium');
  const steps = entries.slice(0, 3).map((p, i) => {
    const step = el('li', `pt-step p${p.place}`);
    step.style.order = [2, 1, 3][i];
    const block = el('div', 'pt-block');
    block.append(el('span', '', p.place));
    step.append(avatarNode(p.avatar, colorOf(p.color)), el('b', '', p.name), el('small', '', p.text), block);
    return step;
  });
  root.append(...steps);
  return root;
}

/** The winner of the evening, on every phone and on the big screen. */
export function finaleView(ranking, { colorOf, me = null, contests = [] }) {
  const root = el('section', 'pt-finale');
  const winners = ranking.filter((p) => p.place === 1);
  const text = winners.length > 1 ? `${listNames(winners.map((p) => p.name))} share the win`
    : winners[0].id === me ? 'You win the evening' : `${winners[0].name} wins the evening`;
  const confetti = el('div', 'pt-confetti');
  confetti.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < 60; n++) {
    const bit = el('i');
    bit.style.cssText = `left:${Math.random() * 100}%;--d:${(Math.random() * 4).toFixed(2)}s;--t:${(3 + Math.random() * 3).toFixed(2)}s;`
      + `--c:${['#f18243', '#f8d2b0', '#5abee1', '#fff'][n % 4]};--x:${Math.round(Math.random() * 160 - 80)}px`;
    confetti.append(bit);
  }
  root.append(confetti, el('h2', '', text), podium(ranking.map((p) => ({ ...p, text: `${p.points} points` })), { colorOf }));
  if (contests.length) {
    const teams = el('div', 'pt-best-teams');
    teams.append(...contests.map((c) => {
      const best = c.standings.filter((t) => t.place === 1);
      const line = el('p');
      line.append(el('span', '', c.title), el('b', '', listNames(best.map((t) => t.name))), el('span', '', `${best[0].score} on average`));
      return line;
    }));
    root.append(teams);
  }
  // Only the totals count now, not what the last match changed.
  if (ranking.length > 3) root.append(rankingList(ranking.slice(3).map((p) => ({ ...p, gained: 0, was: null })), { colorOf, me }));
  return root;
}
