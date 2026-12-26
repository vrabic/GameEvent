// What the server and the page both need to know about Hint Heist.
export const COLUMNS = 6;
export const BOXES = 24;
export const LOOT = 7; // boxes per crew
export const EMPTY = 2; // what is in a box: 0 or 1 for the crew it belongs to, or one of these
export const ALARM = 3;
export const WIN_BONUS = 5;
export const MAX_HINT = 20;
export const MAX_MEANT = 5;
export const MAX_CHAT = 80;

export const CREWS = [{ name: 'Foxes', loot: 'coins' }, { name: 'Owls', loot: 'gems' }];

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}]/gu, '');

/** What is wrong with a hint, in words for the planner, or null if it is fine. */
export function problemWith(hint, words) {
  const text = hint.trim();
  if (!text) return 'Write one word first.';
  if (/\s/.test(text)) return 'Only one word is allowed.';
  if (!/^\p{L}[\p{L}\p{M}'’-]*$/u.test(text) || [...text].length > MAX_HINT) return 'Use letters only, 20 at most.';
  const said = plain(text);
  const close = words.find((word) => {
    const other = plain(word);
    const [short, long] = said.length < other.length ? [said, other] : [other, said];
    return short === long || (short.length > 2 && long.startsWith(short)) || (short.length > 3 && long.endsWith(short));
  });
  return close ? `Too close to the word ${close}, which is on a box.` : null;
}

/** The boxes a crew is about to open, best first. picks: person => boxes, in the order they were made. */
export function planOf(picks, limit) {
  const votes = new Map();
  let voters = 0;
  for (const boxes of picks) {
    if (boxes.length) voters++;
    for (const box of boxes) votes.set(box, (votes.get(box) ?? 0) + 1);
  }
  // One person alone does not open a box for a big crew.
  const needed = Math.ceil(voters / 4);
  return [...votes].filter(([, n]) => n >= needed).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, limit).map(([box]) => box);
}
