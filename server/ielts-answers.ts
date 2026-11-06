// 本地剑雅 15–20 听力答案键（个人学习用；不随音频/PDF 分发）。
// 格式：每套 40 题，题间用 | 分隔，同题多个可接受写法用 ; 分隔。
import type { IeltsCheckResult, IeltsResultItem } from '../src/shared/types.ts';

const BAND_TABLE: Array<[number, string]> = [
  [39, '9.0'],
  [37, '8.5'],
  [35, '8.0'],
  [32, '7.5'],
  [30, '7.0'],
  [26, '6.5'],
  [23, '6.0'],
  [18, '5.5'],
  [16, '5.0'],
  [13, '4.5'],
  [10, '4.0'],
  [6, '3.5'],
  [4, '3.0'],
  [3, '2.5'],
  [2, '2.0'],
  [1, '1.0'],
  [0, '0.0'],
];

export function hasIeltsAnswerKey(book: number, test: number): boolean {
  return Boolean(IELTS_ANSWER_KEYS[String(book)]?.[String(test)]);
}

function bandFor(score: number): string {
  return BAND_TABLE.find(([min]) => score >= min)?.[1] ?? '—';
}

function textVariants(value: string): string[] {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return [trimmed, trimmed.replace(/[\s,，]/g, '')];
}

function sameText(given: string, expected: string): boolean {
  const left = textVariants(given);
  const right = textVariants(expected);
  return left.some((item) => right.includes(item));
}

/**
 * 填空题区分大小写；选择题（A–H）不区分。
 * 29&30 这类“多选大题”在答案键里两题都写成 B;D，任一顺序都算对。
 */
export function gradeIeltsAnswers(
  book: number,
  test: number,
  answers: Record<string, unknown>,
): IeltsCheckResult {
  const raw = IELTS_ANSWER_KEYS[String(book)]?.[String(test)];
  if (!raw) throw new Error('这套题的答案键还没录入。');
  const chunks = raw.split('|');
  if (chunks.length !== 40) throw new Error('这套题的答案键不完整。');

  const items: IeltsResultItem[] = chunks.map((chunk, index) => {
    const number = index + 1;
    const alternatives = chunk
      .split(';')
      .map((item) => item.trim())
      .filter(Boolean);
    const given = String(answers[String(number)] ?? '').trim();
    const isChoice = alternatives.every((item) => /^[A-H]$/i.test(item));
    const correct = isChoice
      ? alternatives.some((item) => item.toUpperCase() === given.toUpperCase())
      : alternatives.some((item) => sameText(given, item));
    return {
      number,
      given,
      expected: alternatives.join(' / '),
      correct: Boolean(given) && correct,
    };
  });

  // 29&30 这类“IN EITHER ORDER”/多选：两个空必须各填一个不同字母，
  // 只填 B/B 不能算对；B/D 或 D/B 都算对。选择题不区分大小写。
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
  const sectionScores = [0, 1, 2, 3].map(
    (section) =>
      items
        .slice(section * 10, section * 10 + 10)
        .filter((item) => item.correct).length,
  );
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

export const IELTS_ANSWER_KEYS: Record<string, Record<string, string>> = {
  "15": {
    "1": "jamieson|afternoon|communication|week|10;ten|suit|passport|personality|feedback|time|A|B|A|C|river|1422|top|pass|steam|capital|G|F|A|E|B|C|C|A|B;D|B;D|shelter|oil|roads|insects|grass;grasses|water|soil|dry|simple|nest;nests",
    "2": "Eustatis|review|dance|Chat|healthy|posters|wood|lake|insects|blog|C|A|B|C|E|C|B|A|G|D|B;D|B;D|B;C|B;C|G|B|D|C|H|F|Irrigation|women|wire;wires|seed;seeds|posts|transport|preservation|fish;fishes|bees|design",
    "3": "furniture|meetings|diary|detail;details|1;one year|deliveries|tidy|team|heavy|customer|B|A|C|B|C|B|B;D|B;D|A;E|A;E|page|size|graphic;graphics|structure|purpose|assumption;assumptions|A|C|C|B|mud|clay|metal|hair|bath;baths|disease;diseases|perfume|salt|science|tax",
    "4": "journalist|shopping|Staunfirth|return|23.70|online|delay|information|platform;platforms|parking|D|C|G|H|A|E|A;D|A;D|A;C|A;C|B|A|B|A|A|A|B|B|A|C|wealth|technology|power|textile;textiles|machines|newspapers|local|lighting|windows|Advertising",
  },
  "16": {
    "1": "egg|tower|car|animals|bridge|movie;film|decorate|Wednesdays|Fradstone|parking|C|A|B|C|C|H|C|G|B|I|C;E|C;E|B;E|B;E|D|C|A|H|F|G|practical|publication|choices|negative|play|capitalism|depression|logic|opportunity|practice;practise",
    "2": "frame|195|payment|Grandparents|colour;color|hand|background|focus|ten;10 days|plastic|C|B|A|A|C|D|A|B|B;C|B;C|B|A|C|C|history|paper|humans;people|stress|graph|evaluate|creativity|therapy|fitness|balance|brain|motivation|isolation|calories|obesity|habit",
    "3": "park|blue|reference|story|rain|snack|medication|helmet|tent|199|A;C|A;C|B;C|B;C|D|F|A|H|C|G|C;D|C;D|C;E|C;E|C|A|B|A|A|C|grandmother|decade|equipment|economic|basic|round|bone|rough|style|sheep",
    "4": "28th|550|Chervil|garage|garden|parking|wood|bridge|monument|March|C|A|B|B|C|F|A|I|E|H|B;C|B;C|B;C|B;C|C|F|D|E|B|A|spice;spices|colony;settlement|fat|head|movement|balance;balancing|brain|smell|rats|forest",
  },
  "17": {
    "1": "litter|dogs|insects|butterflies|wall|island|boots|beginners|spoons|35;thirty five|A|C|B|B|A;D|A;D|B;C|B;C|D;E|D;E|A|B|B|A|C|C|A|E|F|C|puzzle|logic|confusion|meditation|stone|coins|tree|breathing|paper|anxiety",
    "2": "collecting|records|West|transport|art|hospital|garden|quiz|tickets|poster|B|C|C|B|D|C|G|A|E|F|D;E|D;E|D|C|A|E|F|B|C|C|321,000|vocabulary|podcast|smartphones|bilingual|playground|picture|grammar|identity|fluent",
    "3": "family|fit|hotels|Carrowniskey|week|bay|September|19;nineteen|30;thirty|boots|B;E|B;E|C|C|A|E|D|G|F|C|B|A|A|B|C|A|D|B|F|H|mud|feathers|shape|moon|neck|evidence|destinations|oceans|recovery|atlas",
    "4": "floor;floors|fridge|shirts|windows|balcony|electrician|dust|police|training|review|A|A|A|C|A|C|B|C|B|A|C;E|C;E|A;D|A;D|B|F|A|D|C|G|golden|healthy|climate|rock;rocks|diameter|tube|fire|steam|cloudy|litre;liter",
  },
  "18": {
    "1": "DW30 7YZ|24 April;24th April|dentist|parking|Claxby|late|evening|supermarket|pollution|storage|C|A|A|B;E|B;E|B|G|D|A|F|A|B|A|C|B|A|B;E|B;E|A;C|A;C|fences|family|helicopters|stress|sides|breathing|feet|employment|weapons|tourism",
    "2": "training|discount|taxi|service|English|Wivenhoe|equipment|9.75|deliveries|Sunday|B;E|B;E|B;C|B;C|G|C|D|B|H|A|C|A|B|B|A;B|A;B|D|A|C|F|convenient|suits|tailor|profession|visible|string;strings|waist;waists|perfume|image|handbag",
    "3": "Marrowfield|relative|socialise;socialize|full|Domestic Life|clouds|timing|Animal Magic|movement;animal movement|dark|B;C|B;C|B;D|B;D|C|B|B|C|A|A|A;E|A;E|B;D|B;D|G|E|B|C|F|A|technical|cheap|thousands|identification|tracking|military|location|prediction|database|trust",
    "4": "receptionist|Medical|Chastons|appointments|database|experience|confident|temporary|1.15|parking|B|A|A|C|F|G|E|A|C|B|B;D|B;D|D|A|C|G|F|A|B|C|plot|poverty|Europe|poetry|drawings|furniture|lamps|harbour;harbor|children|relatives",
  },
  "19": {
    "1": "69;sixty-nine|stream|data|map|visitors|sounds|freedom|skills|4.95|leaders|B|A|B|C|A|G|C|B|D|A|B;D|B;D|A;E|A;E|D|G|C|B|F|H|walls|son|fuel|oxygen|rectangular|lamps|family|winter|soil|rain",
    "2": "Mathieson|beginners|college|New|11;eleven|instrument|ear|clapping|recording|alone|A|B|A|B|C|A|C;E|C;E|A;B|A;B|A|B|B|B|E|B|A|C|C|A|move|short|discs|oxygen|tube|temperatures|protein|space|seaweed|endangered",
    "3": "harbour;harbor|bridge|3.30;three thirty;half 3;three|Rose;rose|sign|purple|samphire|melon|coconut|strawberry|C|D|F|G|B|H|D;E|D;E|B;C|B;C|C|B|A|A|C|C|H|E|B|F|clothing|mouths|salt|toothpaste|fertilisers;fertilizers|nutrients|growth|weight|acid|society",
    "4": "Kaeden|locker;lockers|passport|uniform|third;3rd|0412 665 903|yellow|plastic|ice|gloves|C;E|C;E|A;D|A;D|A|B|C|A|C|B|A|C|A|B|C|D|F|A|C|G|competition|food|disease|agriculture|maps|cattle|speed|monkeys|fishing|flooding",
  },
  "20": {
    "1": "fish|roof|Spanish|vegetarian|Audley|hotel|reviews|local|30;thirty|average|A|B|C|A|B|C|A;E|A;E|C;E|C;E|C;E|C;E|A;C|A;C|A;B|A;B|A|B|A|C|factories|dead|whale|apartments|park|art|beaches|ferry|bikes|drone",
    "2": "break|time|shower|money|memory|lifting|fail|taxi|insurance|stress|D|I|H|E|A|B|B|A|B|A|D|G|B|A|E|C|A|A|B|C|photos;photographs;pictures|vegan|chefs;cooks|journalists;reporters|health|coffee|environment|reputation|price;cost|soil",
    "3": "239;two hundred thirty-nine;two hundred and thirty-nine|modern|lamp|Aaron|damage|electronic|insurance|space;Space|app|exchanges|B|A|A|C|B|C|B|A|G|E|B|A|C|A|C|B|F|E|B|D|adaptation|cognitive|desks|taps|blue|voice|pregnant|shoulders|police|temperature",
    "4": "Kings;King's|125;one hundred and twenty-five;one hundred twenty-five|walking|boat|Tuesday|space|vegetarian|2.30;two thirty|75;seventy-five|port|B;C|B;C|A;C|A;C|D|F|B|H|C|G|C;E|C;E|A;C|A;C|C|A|A|B|B|C|rats|snakes|tourism|traffic|rain|poison|building|dog|noise|combination",
  },
};
