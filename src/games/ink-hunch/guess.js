const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const squash = (text) => plain(text).replaceAll(' ', '');

/** How a guess compares with the word: 'right', 'close' or 'wrong'. */
export function judge(guess, word) {
  const target = squash(word);
  const said = plain(guess);
  // "icecream" and "is it an ice cream?" both count for "ice cream".
  if (squash(guess) === target || ` ${said} `.includes(` ${plain(word)} `)) return 'right';
  const bare = said.replace(/^(a|an|the) /, '').replaceAll(' ', '');
  if (bare === target) return 'right';
  // Anything that would give the word away to the others must not be 'wrong'.
  if (target.length >= 4 && (bare.includes(target) || oneEditApart(bare, target))) return 'close';
  if (bare === `${target}s` || `${bare}s` === target) return 'close';
  return 'wrong';
}

// One letter added, missing, changed, or two neighbours swapped.
function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const [x, y] = [a.slice(start), b.slice(start)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1)
    || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** The word with only the letters at the shown positions, others as '_'. */
export function mask(word, shown) {
  return [...word].map((letter, i) => (letter === ' ' || shown.has(i) ? letter : '_')).join('');
}
