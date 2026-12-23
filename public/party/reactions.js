import { avatarNode } from './avatars.js';

// Also imported by the server, which passes on the index only.
export const REACTIONS = ['👏', '😂', '🔥', '😮', '💀', '❤️', '🎉', '😭'];

const NAMES = ['Applause', 'Laughing', 'Fire', 'Wow', 'I am dead', 'Love', 'Party', 'Crying'];
const FLOAT_MS = 3200;
const STAY_OPEN_MS = 4000; // after the last tap
const MAX_FLOATING = 40;

/** The layer in which reactions float up. It never catches a tap. */
export function createReactionLayer({ colorOf }) {
  const root = document.createElement('div');
  root.className = 'pt-floats';
  root.setAttribute('aria-hidden', 'true');
  return {
    root,
    show(player, reaction) {
      if (!REACTIONS[reaction] || document.hidden) return;
      while (root.childElementCount >= MAX_FLOATING) root.firstChild.remove();
      const node = document.createElement('div');
      node.className = 'pt-float';
      node.style.left = `${6 + Math.random() * 82}%`;
      node.style.marginBottom = `${Math.round(Math.random() * 90)}px`;
      node.style.setProperty('--sway', `${Math.round(Math.random() * 80 - 40)}px`);
      const emoji = document.createElement('span');
      emoji.className = 'pt-emoji';
      emoji.textContent = REACTIONS[reaction];
      node.append(emoji);
      if (player) {
        const who = document.createElement('span');
        who.className = 'pt-who';
        const name = document.createElement('span');
        name.textContent = player.name;
        who.append(avatarNode(player.avatar, colorOf(player.color)), name);
        node.append(who);
      }
      root.append(node);
      setTimeout(() => node.remove(), FLOAT_MS);
    },
  };
}

/**
 * The button that opens the emojis. It stays folded away, so that it covers
 * as little of a game as possible, and never takes the keyboard focus from it.
 */
export function createReactionBar({ onReact }) {
  const root = document.createElement('div');
  root.className = 'pt-react';
  const list = document.createElement('div');
  list.className = 'pt-react-list';
  list.id = 'pt-react-list';
  list.hidden = true;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'pt-react-toggle';
  toggle.textContent = '😀';
  toggle.setAttribute('aria-label', 'Send a reaction');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', list.id);
  let idle;
  const open = (on) => {
    clearTimeout(idle);
    if (on) idle = setTimeout(() => open(false), STAY_OPEN_MS);
    list.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
  };
  toggle.addEventListener('click', () => open(list.hidden));
  REACTIONS.forEach((emoji, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = emoji;
    button.setAttribute('aria-label', NAMES[i]);
    button.addEventListener('click', () => { onReact(i); open(true); });
    list.append(button);
  });
  // Space and the arrow keys steer games: a focused button must not react to them.
  root.addEventListener('pointerdown', (event) => event.preventDefault());
  for (const type of ['pointerdown', 'touchstart']) root.addEventListener(type, (event) => event.stopPropagation(), { passive: type === 'touchstart' });
  root.append(list, toggle);
  return { root, close: () => open(false) };
}
