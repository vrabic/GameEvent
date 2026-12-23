import { avatarNode } from './avatars.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const teamNames = (p, contests) => contests.filter((c) => c.id in (p.teams ?? {})).map((c) => c.teams[p.teams[c.id]]);

/** Everybody in the room, as cards. Only new arrivals are animated. */
export function createPlayerWall({ colorOf }) {
  const root = el('ul', 'pt-wall');
  let cards = null; // id => { key, node }, so that unchanged cards are left alone
  return {
    root,
    update(players, { me = null, host = null, contests = [] } = {}) {
      root.style.setProperty('--cols', players.length <= 4 ? 2 : players.length <= 12 ? 3 : 4);
      const next = new Map(players.map((p) => {
        const key = JSON.stringify([p, p.id === me, p.id === host, teamNames(p, contests)]);
        const before = cards?.get(p.id);
        if (before?.key === key) return [p.id, before];
        const card = el('li', 'pt-card');
        card.classList.toggle('me', p.id === me);
        card.classList.toggle('away', !p.online);
        card.classList.toggle('new', cards !== null && !before);
        const text = el('div', 'pt-card-text');
        text.append(el('b', '', p.name));
        const notes = [...teamNames(p, contests), p.id === me && 'You', p.id === host && 'Host', p.bot && 'Bot', !p.online && 'Reconnecting'].filter(Boolean);
        if (notes.length) text.append(el('small', '', notes.join(', ')));
        card.append(avatarNode(p.avatar, colorOf(p.color)), text);
        return [p.id, { key, node: card }];
      }));
      const nodes = [...next.values()].map(({ node }) => node);
      if (nodes.length !== root.childElementCount || nodes.some((node, i) => root.children[i] !== node)) root.replaceChildren(...nodes);
      cards = next;
    },
  };
}
