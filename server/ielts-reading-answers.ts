// 本地剑雅 15–20 阅读答案键（个人学习用；不随音频/PDF 分发）。
// 每套 40 题，题间用 | 分隔，同题多个可接受写法用 ; 分隔。
import type { IeltsReadingCheckResult, IeltsResultItem } from '../src/shared/types.ts';

const BAND_TABLE: Array<[number, string]> = [
  [39, '9.0'],
  [37, '8.5'],
  [35, '8.0'],
  [33, '7.5'],
  [30, '7.0'],
  [27, '6.5'],
  [23, '6.0'],
  [19, '5.5'],
  [15, '5.0'],
  [13, '4.5'],
  [10, '4.0'],
  [8, '3.5'],
  [6, '3.0'],
  [4, '2.5'],
  [2, '2.0'],
  [1, '1.0'],
  [0, '0.0'],
];

export function hasIeltsReadingAnswerKey(book: number, test: number): boolean {
  return Boolean(IELTS_READING_KEYS[String(book)]?.[String(test)]);
}

function bandFor(score: number): string {
  return BAND_TABLE.find(([min]) => score >= min)?.[1] ?? '—';
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[.,，。]/g, '')
    .replace(/\s+/g, ' ');
}

/** 阅读判分大小写不敏感；T/F/NG、Y/N 接受缩写或全称。 */
function aliases(value: string): string[] {
  const normalized = normalize(value);
  const map: Record<string, string[]> = {
    t: ['true'],
    true: ['true'],
    f: ['false'],
    false: ['false'],
    ng: ['not given'],
    'not given': ['not given'],
    y: ['yes'],
    yes: ['yes'],
    n: ['no'],
    no: ['no'],
  };
  return map[normalized] ?? [normalized];
}

function sameAnswer(given: string, expected: string): boolean {
  const left = aliases(given);
  const right = aliases(expected);
  return left.some((item) => right.includes(item));
}

export function gradeIeltsReading(
  book: number,
  test: number,
  answers: Record<string, unknown>,
): IeltsReadingCheckResult {
  const raw = IELTS_READING_KEYS[String(book)]?.[String(test)];
  if (!raw) throw new Error('这套题的阅读答案键还没录入。');
  const chunks = raw.split('|');
  if (chunks.length !== 40) throw new Error('这套题的阅读答案键不完整。');

  const items: IeltsResultItem[] = chunks.map((chunk, index) => {
    const number = index + 1;
    const alternatives = chunk.split(';').map((item) => item.trim()).filter(Boolean);
    const given = String(answers[String(number)] ?? '').trim();
    const isChoice = alternatives.every((item) => /^[A-H]$/i.test(item));
    const correct = isChoice
      ? alternatives.some((item) => item.toUpperCase() === given.toUpperCase())
      : alternatives.some((item) => sameAnswer(given, item));
    return {
      number,
      given,
      expected: alternatives.join(' / '),
      correct: Boolean(given) && correct,
    };
  });

  // 23&24 / 25&26 这类“IN EITHER ORDER”：两空必须各填一个不同字母。
  for (let index = 0; index < items.length - 1; index += 1) {
    const first = chunks[index].split(';').map((item) => item.trim()).filter(Boolean);
    const second = chunks[index + 1].split(';').map((item) => item.trim()).filter(Boolean);
    if (
      first.length < 2 ||
      second.length < 2 ||
      !first.every((item) => /^[A-H]$/i.test(item)) ||
      !second.every((item) => /^[A-H]$/i.test(item))
    ) {
      continue;
    }
    const firstKey = first.map((item) => item.toUpperCase()).sort().join('');
    const secondKey = second.map((item) => item.toUpperCase()).sort().join('');
    if (firstKey !== secondKey) continue;
    const given = new Set(
      [items[index].given, items[index + 1].given]
        .map((item) => item.toUpperCase())
        .filter(Boolean),
    );
    const correct = given.size === first.length && first.every((item) => given.has(item.toUpperCase()));
    items[index].correct = correct;
    items[index + 1].correct = correct;
    index += 1;
  }

  const score = items.filter((item) => item.correct).length;
  const sectionScores = [0, 1, 2].map((section) => {
    const from = section === 0 ? 0 : section === 1 ? 13 : 26;
    const to = section === 0 ? 13 : section === 1 ? 26 : 40;
    return items.slice(from, to).filter((item) => item.correct).length;
  });
  return {
    book,
    test,
    score,
    total: 40,
    sectionScores,
    band: bandFor(score),
    items,
  };
}
export const IELTS_READING_KEYS: Record<string, Record<string, string>> = {
  "15": {
    "1": "oval|husk|seed|mace|FALSE|NOT GIVEN|TRUE|Arabs|plague|lime|Run|Mauritius|tsunami|C|B|E|G|D|human error|car sharing;car-sharing;carsharing|ownership|mileage|C;D|C;D|A;E|A;E|A|C|C|D|A|B|E|A|D|E|B|unique expeditions;expeditions|uncontacted;isolated|land surface;surface",
    "2": "B|C|F|D|E|A|safety|traffic|carriageway|mobile|dangerous|communities|healthy|F|A|D|A|genetic traits|heat loss|ears|insulating fat;fat|carbon emissions;emissions|B|C|A|C|C|A|B|B|D|F|H|C|D|E|NOT GIVEN|YES|NO|NO",
    "3": "TRUE|FALSE|NOT GIVEN|TRUE|NOT GIVEN|FALSE|TRUE|resignation|materials|miners|family|collectors|income|iii|vi|v|x|iv|viii|i|wheels|film|filter|waste|performance|servicing|C|B|F|A|E|D|F|B|C|G|B|D|A|A",
    "4": "water|diet|drought|erosion|desert|branches;its branches;huarango branches;the branches|leaves and bark;bark and leaves;leaves, bark;bark, leaves|trunk;its trunk;huarango trunk;the trunk|NOT GIVEN|FALSE|TRUE|FALSE|NOT GIVEN|NOT GIVEN|FALSE|TRUE|FALSE|FALSE|TRUE|words|finger|direction|commands|fires|technology|award|D|E|F|H|B|C|D|B|YES|NOT GIVEN|NO|YES|NOT GIVEN|D",
  },
  "16": {
    "1": "FALSE|FALSE|NOT GIVEN|TRUE|TRUE|FALSE|TRUE|violent|tool|meat|photographer|game|frustration|iv|vii|ii|v|i|viii|vi|city|priests|trench|location|B;D|B;D|B|D|C|C|C|E|C|B|A|C|A|A|B|C",
    "2": "TRUE|NOT GIVEN|TRUE|FALSE|FALSE|TRUE|TRUE|NOT GIVEN|Ridgeway|documents|soil|fertility|Rhiannon|D|C|A|G|B|H|E|YES|NO|NOT GIVEN|YES|NOT GIVEN|NO|B|C|B|D|D|A|C|F|G|FALSE|NOT GIVEN|NOT GIVEN|TRUE|TRUE",
    "3": "FALSE|NOT GIVEN|FALSE|TRUE|TRUE|lightweight|bronze|levels|hull|triangular|music|grain|towboats|D|C|F|H|G|B|microorganisms;micro-organisms|reindeer|insects|B;C|B;C|A;C|A;C|NOT GIVEN|TRUE|TRUE|NOT GIVEN|FALSE|FALSE|H|D|G|C|A|warm;warm winter|summer|mustard plant;mustard plants;mustard",
    "4": "posts|canal|ventilation|lid|weight|climbing|FALSE|NOT GIVEN|FALSE|TRUE|gold|architect;the architect;architect's name;the architect's name;architect name;the architect name|harbour;harbor;the harbour;the harbor|A|B|D|B|D|H|F|B|C|YES|NO|NOT GIVEN|YES|iii|vi|ii|i|vii|v|C|B|A|NO|NOT GIVEN|YES|NO|YES",
  },
  "17": {
    "1": "population|suburbs|businessmen|funding|press|soil|FALSE|NOT GIVEN|TRUE|TRUE|FALSE|FALSE|NOT GIVEN|A|F|E|D|fortress|bullfights|opera|salt|shops|C;D|C;D|B;E|B;E|H|J|F|B|D|NOT GIVEN|NO|NO|YES|B|C|A|B|D",
    "2": "rock|cave|clay|Essenes|Hebrew|NOT GIVEN|FALSE|TRUE|TRUE|FALSE|FALSE|TRUE|NOT GIVEN|C|B|E|A|C|B|D|A|C|A|flavour;flavor|size|salt|D|A|A|C|A|NO|NOT GIVEN|YES|NO|NOT GIVEN|F|D|E|B",
    "3": "carnivorous|scent|pouch|fossil|habitat|TRUE|FALSE|NOT GIVEN|FALSE|NOT GIVEN|FALSE|TRUE|NOT GIVEN|F|G|A|H|B|E|C|B;C|B;C|solid|orangutan;orang-utan;sumatran orangutan;sumatran orang-utan|carbon stocks|biodiversity|D|B|C|D|C|NO|YES|NOT GIVEN|NO|H|D|I|B|F",
    "4": "FALSE|FALSE|NOT GIVEN|TRUE|NOT GIVEN|TRUE|droppings|coffee|mosquitoes|protein|unclean|culture|houses|E|A|D|F|C|descendants|sermon|fine|innovation|B;E|B;E|B;D|B;D|D|E|F|B|H|E|FALSE|NOT GIVEN|NOT GIVEN|TRUE|memory|numbers|communication|visual",
  },
  "18": {
    "1": "lettuces|1,000 kg|consumption;food consumption|pesticides|journeys|producers|flavour;flavor|TRUE|NOT GIVEN|FALSE|TRUE|FALSE|NOT GIVEN|B|A|C|E|B|B|C|C|fire|nutrients|cavities|hawthorn|rare|C|F|A|E|B|sustainability|fuel|explosions|bankrupt|C|D|B|D|A",
    "2": "antlers;deer antlers|posts;timber posts|tree trunks|oxen|glaciers|druids|burial|calendar|TRUE|FALSE|FALSE|TRUE|NOT GIVEN|C|A|B|D|C|D|YES|NOT GIVEN|NO|YES|C|A|E|NOT GIVEN|NOT GIVEN|TRUE|FALSE|TRUE|NOT GIVEN|FALSE|transport|staircases|engineering|rule|Roman|Paris|outwards",
    "3": "G|D|C|F|architects|moisture|layers|speed|C|A|B|D|A|iii|viii|vi|v|vii|i|iv|A|C|B|speed|fifty;50|strict|B|A|C|C|H|D|F|E|B|NO|NOT GIVEN|YES|NO|NOT GIVEN",
    "4": "D|C|E|B|D|energy|food|gardening|obesity|C;D|C;D|A;D|A;D|B|C|D|C|B|A|E|B|D|YES|NO|NOT GIVEN|YES|YES|NOT GIVEN|NO|NO|I|F|A|C|H|E|B|A|D|C",
  },
  "19": {
    "1": "FALSE|FALSE|NOT GIVEN|FALSE|NOT GIVEN|TRUE|TRUE|paint|topspin|training|intestines;gut|weights|grips|D|G|C|A|G|B|B;D|B;D|C;E|C;E|grain|punishment|ransom|D|A|C|D|G|J|H|B|E|C|YES|NOT GIVEN|NO|NOT GIVEN",
    "2": "piston|coal|workshops|labour;labor|quality|railway;railways|sanitation|NOT GIVEN|FALSE|NOT GIVEN|TRUE|TRUE|NOT GIVEN|D|F|A|C|F|injury|serves|excitement|visualisation;visualization|B;D|B;D|A;E|A;E|H|A|C|B|J|I|YES|NOT GIVEN|YES|NOT GIVEN|NO|C|B|D",
    "3": "FALSE|FALSE|TRUE|NOT GIVEN|TRUE|NOT GIVEN|FALSE|caves|stone|bones|beads|pottery|spices|G|A|H|B|carbon|fires|biodiversity|ditches|subsidence|A|C|D|B|D|A|C|B|C|E|F|B|NO|YES|NO|NOT GIVEN|NOT GIVEN|YES",
    "4": "FALSE|TRUE|FALSE|NOT GIVEN|FALSE|TRUE|colonies|spring|endangered|habitat;habitats|Europe|southern|diet|C|F|E|D|D|B|A|E|B|C|waste|machinery|caution|C|C|B|A|egalitarianism|status|hunting|domineering|autonomy|NOT GIVEN|NO|YES|NOT GIVEN|NO",
  },
  "20": {
    "1": "F|F|F|NG|T|T|bulbs|soil|feathers|deer|1980|funding|stakeholders|C|G|B|E|C|B|A|B|C|A|oak|flooring|keel|C|A|D|C|B|G|F|E|D|Y|NG|N|Y|Y",
    "2": "tail|flippers|hair|seagrasses|lips|buoyancy|T|NG|F|NG|T|NG|T|B|F|B|laziness|anxious|threats|exams|perfectionists|guilt|A;C|A;C|A;E|A;E|N|Y|NG|N|NG|Y|F|D|H|B|G|B|D|C",
    "3": "potatoes|butter|meat|crystals|cellophane|tin|refrigerator|NG|T|F|T|F|NG|v|ii|iv|viii|ii|vi|C;E|C;E|B;D|B;D|tentacles|protection|colour|A|A|B|B|A|C|C|C|B|D|B|C|B|C",
    "4": "teacher|charcoal|skyscrapers|flowers|bones|landscape|rivers|F|T|F|T|NG|NG|C|A|D|F|pumps|dams|float|crops|trees|B|E|A|C|D|G|B|C|B|D|E|B|C|A|jackals|diseases|food|foxes",
  },
};
