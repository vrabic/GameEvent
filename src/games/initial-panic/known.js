import { fold, tidy, withoutArticle } from '../../../public/games/initial-panic/letters.js';
import { SAME, fixed, rotating } from './categories.js';

// The members and observer states of the United Nations.
const STATES = `AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ
  EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY
  MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ
  TD TG TH TJ TL TM TN TO TR TT TV TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW`.split(/\s+/);
const LANGUAGES = ['en', 'de', 'bs', 'hr', 'sr-Latn'];
// What people say instead of the official name.
const SPOKEN = {
  BA: 'Bosnia,Bosnien,Bosna,BiH', US: 'USA,US,America,Amerika,United States of America', GB: 'UK,Great Britain,Britain,Grossbritannien,Velika Britanija', NL: 'Holland,Holandija,Nizozemska',
  CZ: 'Czech Republic,Tschechische Republik', CI: 'Ivory Coast,Elfenbeinküste', MK: 'Macedonia,Mazedonien,Makedonija', AE: 'Emirates,Emirate,UAE,VAE', CD: 'Congo,Kongo,DR Congo',
  MM: 'Burma,Birma', SZ: 'Swaziland,Swasiland', PS: 'Palestine,Palästina,Palestina', KR: 'Korea', VA: 'Vatican,Vatikan', BY: 'Weissrussland,Bjelorusija', TL: 'East Timor,Osttimor', CV: 'Cape Verde,Kap Verde', ZA: 'Južna Afrika', TR: 'Turkey', FM: 'Micronesia,Mikronesien', KN: 'Saint Kitts', VC: 'Saint Vincent',
};

const squash = (text) => withoutArticle(fold(text)).replace(/\b(saint|sankt)\b/g, 'st').replace(/[^\p{L}\p{N}]+/gu, '');
// Koeln and Köln, Djakovo and Đakovo, "street foods" and "street food".
const spelling = (text) => squash(text).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/dj/g, 'd')
  .replace(/(?<=...)s$/, '');

const tables = new Map(); // category id => Map: spelling => the one all spellings share

function tableOf(id) {
  if (tables.has(id)) return tables.get(id);
  const table = new Map();
  const add = (word, key) => { if (!table.has(spelling(word))) table.set(spelling(word), key); };
  if (id === 'country') {
    const names = LANGUAGES.map((language) => new Intl.DisplayNames(language, { type: 'region' }));
    for (const code of STATES) {
      for (const name of names) add(name.of(code).replace(/\(.*\)/, ''), code);
      for (const name of SPOKEN[code]?.split(',') ?? []) add(name, code);
    }
  }
  // "New York" and "Police officer" are the only names with a space in there.
  for (const group of (SAME[id] ?? '').split(';')) {
    const words = group.trim().replace('New York', 'NewYork').replace('Police officer', 'Policeofficer').split(/\s+/);
    for (const word of words) if (word) add(word, spelling(words[0]));
  }
  tables.set(id, table);
  return table;
}

/** Two answers with the same key are the same thing. */
export const keyOf = (text, id) => tableOf(id).get(spelling(text)) ?? spelling(text);

const wordsOf = new Map([...fixed, ...rotating].map(({ id, words }) => [id, words]));
wordsOf.set('country', STATES.map((code) => tidy(new Intl.DisplayNames('en', { type: 'region' }).of(code).replace(/ \(.*\)/, '').replace(' & ', ' and '))));
const mapped = new Map(['city', 'country', 'river'].map((id) => [id, new Set(wordsOf.get(id).map((word) => keyOf(word, id)))]));

/** True for places the game knows. Others can be right as well. */
export const isMapped = (text, id) => Boolean(mapped.get(id)?.has(keyOf(text, id)));

/** Words a bot could write. */
export const wordsFor = (id) => wordsOf.get(id);
