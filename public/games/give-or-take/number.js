// Writing and reading numbers. Only whole numbers are played, so that a comma
// or a dot can never mean different things to people from different countries.
export const MAX_VALUE = 999_999_999_999;
const GAP = '\u202f'; // a narrow space, reads the same everywhere

/** 2500000 becomes "2 500 000", unless it is a year. */
export function format(value, isYear = false) {
  return isYear ? String(value) : String(value).replace(/\B(?=(\d{3})+$)/g, GAP);
}

/** What somebody typed or pasted as a number, or null. Everything but digits is skipped. */
export function parse(text) {
  const digits = text.replace(/\D/g, '');
  return digits ? Math.min(MAX_VALUE, Number(digits)) : null;
}

/** "2.5 million" for a check of long numbers, or null for those easy to read. */
export function inWords(value) {
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million']]) {
    if (value >= size) {
      const count = Math.floor(value / size * 100) / 100;
      return `${count * size === value ? '' : 'about '}${count} ${name}`;
    }
  }
  return null;
}
