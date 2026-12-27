// How answers are read, whatever the language or the script. Used by both halves.

export const MAX_LENGTH = 40;

// Letters that Unicode does not take apart by itself, and Cyrillic as it is
// written in Bosnia, Serbia and Montenegro.
const SPELLED = {
  đ: 'd', ð: 'd', ł: 'l', ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', þ: 'th', ı: 'i',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'd', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm',
  н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's',
};

/** Plain small letters a to z: 'Šibenik' becomes 'sibenik', 'Đakovo' 'dakovo'. */
export const fold = (text) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[^a-z]/gu, (c) => SPELLED[c] ?? c);

/** An answer without stray spaces, quotes and control characters. */
export function tidy(raw) {
  const text = String(raw).normalize('NFC').replace(/[\p{C}\p{Z}\s]+/gu, ' ').replace(/[’‘`´]/g, "'")
    .replace(/^[\s"'“”„«»]+|[\s"'“”„«».,;]+$/gu, '');
  const [first = '', ...rest] = [...text].slice(0, MAX_LENGTH).join('').trim();
  return first.toUpperCase() + rest.join('');
}

const ARTICLE = /^(the|an?|der|die|das|ein|eine|la|le|les|los|las|el|il) (?=.)|^l'(?=.)/;
export const withoutArticle = (folded) => folded.replace(ARTICLE, '');

/** Does the answer start with the letter? Articles may be left aside. */
export function fits(raw, letter, anyWord = false) {
  const text = fold(tidy(raw));
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length < 2) return false;
  const initial = letter.toLowerCase();
  const starts = (part) => part.replace(/^[^\p{L}]+/u, '').startsWith(initial);
  return starts(text) || starts(withoutArticle(text)) || (anyWord && text.split(/[\s-]+/).some(starts));
}
