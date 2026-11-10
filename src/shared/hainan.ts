/**
 * 海南预科课程（EAP / ACW）的静态课程地图。
 *
 * 这里只放课程结构、周主题、任务和词汇，不放老师的原题/答案；
 * 原题与音频走 data/hainan 的本地私有快照，答案键只在服务端。
 */

export type HainanCourseId = 'eap' | 'acw';

/** 海南课程每周词汇在“外语 → 词汇”里的内置词表 id；课程页和词表种子共用。 */
export function hainanVocabDeckId(course: HainanCourseId, week: number): string {
  return `hainan-${course}-w${week}`;
}

/** 课程周总数：Cloud Campus 的 EAP101/ALC1 与 ACW1 都是第 1–15 周。 */
export const HAINAN_WEEK_COUNT = 15;

/**
 * 课表“行政周”第 1 周的周一。
 *
 * 用户 2026-11-10 给的线索：行政周 6 = 国庆回来只有周四周五的那一周（10/5–10/11）
 * = 课程第 2 周。往前推：行政周 1 = 8/31（军训周），行政周 3（9/14）上课程第 1 周，
 * 行政周 4–5（9/21–10/4）没有 ALC1 课，行政周 6（10/5）接课程第 2 周，之后
 * 课程周 = 行政周 − 4。旧代码把行政周 1 当成 9/7，整份课表因此晚了一周。
 */
export const HAINAN_ADMIN_WEEK1_START = '2026-08-31';

/** 课程周 → 行政周的两处例外（其余是 行政周 − 4）。 */
const COURSE_WEEK_TO_ADMIN: Record<number, number> = { 1: 3, 2: 6 };
const ADMIN_WEEK_TO_COURSE: Record<number, number> = { 3: 1, 6: 2 };

function startOfDay(value: Date | string): number | null {
  const date = value instanceof Date ? value : new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return null;
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

/** 日历日期 → 行政周（1 起）；学期开始前返回 null。 */
export function adminWeekForDate(value: Date | string): number | null {
  const day = startOfDay(value);
  const start = startOfDay(HAINAN_ADMIN_WEEK1_START);
  if (day === null || start === null) return null;
  const week = Math.floor((day - start) / 86_400_000 / 7) + 1;
  return week < 1 ? null : week;
}

/** 行政周 → 课程周；军训周、空档周和第 15 周之后返回 null。 */
export function hainanWeekForAdminWeek(adminWeek: number): number | null {
  if (!Number.isFinite(adminWeek) || adminWeek < 1) return null;
  const fixed = ADMIN_WEEK_TO_COURSE[adminWeek];
  if (fixed) return fixed;
  if (adminWeek < 7) return null;
  const week = adminWeek - 4;
  return week > HAINAN_WEEK_COUNT ? null : week;
}

/** 课程周 → 行政周；给“第 N 周对应哪几天”用。 */
export function adminWeekForHainanWeek(week: number): number {
  return COURSE_WEEK_TO_ADMIN[week] ?? week + 4;
}

/** 课程周对应的周一到周日；面板上显示具体日期用。 */
export function hainanWeekRange(week: number): { start: string; end: string } {
  const start = new Date(`${HAINAN_ADMIN_WEEK1_START}T12:00:00`);
  start.setDate(start.getDate() + (adminWeekForHainanWeek(week) - 1) * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const format = (date: Date): string =>
    `${date.getMonth() + 1}/${date.getDate()}`;
  return { start: format(start), end: format(end) };
}

/** 只有落在 1–15 课程周内的日期才返回周次；军训周、空档周、学期外返回 null。 */
export function hainanWeekInTerm(value: Date | string): number | null {
  const admin = adminWeekForDate(value);
  if (admin === null) return null;
  return hainanWeekForAdminWeek(admin);
}

/** 把日历上的某一天换算成课程周；学期外夹到 1 或 15（用于显示）。 */
export function hainanWeekForDate(value: Date | string): number {
  const week = hainanWeekInTerm(value);
  if (week !== null) return week;
  const admin = adminWeekForDate(value);
  if (admin === null) return 1;
  return admin < 6 ? 1 : HAINAN_WEEK_COUNT;
}

/** 当前日期对应的课程周；2026-11-10 = 行政周 11 = 课程第 7 周。 */
export function currentHainanWeek(now: Date = new Date()): number {
  return hainanWeekForDate(now);
}

export interface HainanVocab {
  term: string;
  /** 网站 H5P 词卡上的英文释义；ACW 用，避免把术语直接机翻成中文。 */
  definition?: string;
  meaning: string;
}

export interface HainanWeek {
  week: number;
  title: string;
  /** 本周读写（RW）课会练什么。 */
  rw: string[];
  /** 本周听说（LS）课会练什么。 */
  ls: string[];
  /** 课前/课后任务，不用写得太满。 */
  tasks: string[];
  vocab: HainanVocab[];
}

export interface HainanAssessment {
  id: string;
  label: string;
  weight: string;
  detail: string;
  /** 只做默认日期提示；实际日期以老师/Cloud Campus 为准。 */
  hint?: string;
}

export interface HainanMosAttempt {
  id: string;
  readingScore: number;
  listeningScore: number;
  total: number;
  readingTotal: number;
  listeningTotal: number;
  createdAt: string;
}

export interface HainanMosItem {
  number: number;
  given: string;
  expected: string;
  correct: boolean;
  marks: number;
}

export interface HainanMosResult {
  readingScore: number;
  readingTotal: number;
  listeningScore: number;
  listeningTotal: number;
  total: number;
  totalPossible: number;
  readingItems: HainanMosItem[];
  listeningItems: HainanMosItem[];
}

export interface HainanMosState {
  attempts: HainanMosAttempt[];
  draft: string;
  writingText: string;
  assessments: Record<string, { date: string; score: string }>;
}

export const HAINAN_EAP_WEEKS: HainanWeek[] = [
  {
    week: 1,
    title: 'Academic paragraphs + speaking with confidence',
    rw: ['Understanding academic paragraphs', 'Essay planning', 'Diagnostic writing baseline'],
    ls: ['Speaking with confidence', 'Understanding academic communication'],
    tasks: ['完成 Week 1 课前/课后 Cloud Campus 活动', '整理一段自己的 academic paragraph', '记录诊断测试暴露的问题'],
    vocab: [
      { term: 'academic paragraph', meaning: '学术段落' },
      { term: 'topic sentence', meaning: '主题句' },
      { term: 'supporting detail', meaning: '支撑细节' },
      { term: 'paraphrase', meaning: '转述' },
      { term: 'essay plan', meaning: '文章提纲' },
      { term: 'cohesion', meaning: '衔接' },
    ],
  },
  {
    week: 2,
    title: 'APA 7 referencing + active listening',
    rw: ['Introducing APA 7th referencing', 'Paraphrasing', 'In-text citation basics'],
    ls: ['Active listening cycle', 'Describing materials', 'Expressing opinions 1'],
    tasks: ['做 APA7 quiz', '完成 paraphrase worksheet', '用 2-3 句复述一段听力材料'],
    vocab: [
      { term: 'in-text citation', meaning: '文内引用' },
      { term: 'reference list', meaning: '参考文献列表' },
      { term: 'paraphrase', meaning: '转述' },
      { term: 'active listening', meaning: '主动倾听' },
      { term: 'opinion', meaning: '观点' },
      { term: 'evidence', meaning: '证据' },
    ],
  },
  {
    week: 3,
    title: 'Reading and planning academic writing',
    rw: ['Reading and planning academic writing', 'Building an argument from sources'],
    ls: ['Expressing opinions 2', 'Advantages and disadvantages 1', 'Note-taking at university'],
    tasks: ['给一篇阅读画结构图', '写 3 个 advantages / 3 个 disadvantages', '做 DEP note-taking 练习'],
    vocab: [
      { term: 'outline', meaning: '提纲' },
      { term: 'advantage', meaning: '优点' },
      { term: 'disadvantage', meaning: '缺点' },
      { term: 'note-taking', meaning: '记笔记' },
      { term: 'cause', meaning: '原因' },
      { term: 'effect', meaning: '影响' },
    ],
  },
  {
    week: 4,
    title: 'Deconstructing texts + critiquing writing',
    rw: ['Deconstructing an academic text', 'Critiquing academic writing', 'Essay planning'],
    ls: ['Advantages and disadvantages 2', 'Cornell notes'],
    tasks: ['用 Cornell 格式记一页笔记', '按 checklist 评价一段范文', '整理本周阅读的 3 个关键句'],
    vocab: [
      { term: 'deconstruct', meaning: '拆解' },
      { term: 'critique', meaning: '评论/批判' },
      { term: 'Cornell notes', meaning: '康奈尔笔记' },
      { term: 'cue', meaning: '提示词' },
      { term: 'summary', meaning: '总结' },
      { term: 'argument', meaning: '论证' },
    ],
  },
  {
    week: 5,
    title: 'Writing an academic paragraph',
    rw: ['Planning and writing an academic paragraph', 'Topic sentence → evidence → explanation → conclusion'],
    ls: ['Describing similarities and differences', 'Explaining causes, effects and solutions'],
    tasks: ['写一段 130-150 词的 academic paragraph', '用一句话概括相似点/不同点', '把本周词汇放进自己的句子'],
    vocab: [
      { term: 'concluding sentence', meaning: '结论句' },
      { term: 'explanation', meaning: '解释' },
      { term: 'similarity', meaning: '相似点' },
      { term: 'difference', meaning: '不同点' },
      { term: 'solution', meaning: '解决方案' },
      { term: 'mind map', meaning: '思维导图' },
    ],
  },
  {
    week: 6,
    title: 'MOS revision + timed response',
    rw: ['Critiquing and refining academic writing', 'MOS writing revision'],
    ls: ['Timed MOS speaking response', 'Cornell summaries'],
    tasks: ['计时写一段 MOS 风格段落', '用 1 分钟准备 + 2 分钟说一张口语卡', '把前 6 周词汇过一遍'],
    vocab: [
      { term: 'cohesive device', meaning: '衔接手段' },
      { term: 'timed response', meaning: '限时作答' },
      { term: 'source use', meaning: '资料使用' },
      { term: 'proofread', meaning: '校对' },
      { term: 'structure', meaning: '结构' },
      { term: 'conclusion', meaning: '结论' },
    ],
  },
  {
    week: 7,
    title: 'MOS revision + speaking carousel',
    rw: ['Reviewing and refining academic writing (MOS revision)', 'Timed planning for a source-based paragraph'],
    ls: ['Speaking carousel', 'Mock speaking preparation', 'DEP Prep - Cornell practice task'],
    tasks: [
      '把 W1–W6 的段落、引用和 checklist 过一遍',
      '用 1 分钟准备 + 2 分钟说 3 张 MOS 卡',
      '记下 carousel 里被问住的问题，下次先练',
    ],
    vocab: [
      { term: 'revise', meaning: '复习；修改' },
      { term: 'refine', meaning: '打磨；改进' },
      { term: 'mock', meaning: '模拟的' },
      { term: 'carousel', meaning: '轮转（口语轮站练习）' },
      { term: 'fluency', meaning: '流利度' },
      { term: 'feedback', meaning: '反馈' },
    ],
  },
  {
    week: 8,
    title: 'Mid-Semester Exam Week',
    rw: ['Mid-semester exam (reading + writing)', 'Reading and writing clinic (optional)'],
    ls: ['Listening and speaking clinic (optional)', 'DEP Prep - speaking in academic contexts'],
    tasks: [
      '按 40 分钟阅读 + 20 分钟听力做一套 MOS',
      '限时 50 分钟写一段 130–150 词的 source-based paragraph',
      '把错题按题型归类（TFNG / 填空 / 匹配）',
    ],
    vocab: [
      { term: 'mid-semester', meaning: '期中' },
      { term: 'consolidate', meaning: '巩固' },
      { term: 'accuracy', meaning: '准确度' },
      { term: 'strategy', meaning: '策略' },
      { term: 'clinic', meaning: '辅导课' },
      { term: 'benchmark', meaning: '基准' },
    ],
  },
  {
    week: 9,
    title: 'Academic summary + presentations',
    rw: ['Understanding academic summary', 'Writing an academic summary'],
    ls: ['Academic presentations at university', 'DEP Prep - introduction to oral presentations'],
    tasks: [
      '给一篇 400 词文章写 80 词 summary（只写主旨 + 2 个支撑点）',
      '列一个 3 分钟 presentation 的提纲',
      '背 5 个 presentation 开场句式',
    ],
    vocab: [
      { term: 'summary', meaning: '摘要' },
      { term: 'main idea', meaning: '主旨' },
      { term: 'paraphrase', meaning: '转述' },
      { term: 'audience', meaning: '听众' },
      { term: 'signpost', meaning: '过渡提示词' },
      { term: 'visual aid', meaning: '视觉辅助' },
    ],
  },
  {
    week: 10,
    title: 'Source-based body paragraph + poster intro',
    rw: ['Planning and writing a source-based body paragraph (2–3 sources)', 'Integrating evidence and in-text citation'],
    ls: ['Introduction to academic poster presentations', 'Presenting evidence from academic sources', 'DEP Prep - oral presentation skills'],
    tasks: [
      '用 2–3 个来源写一段 body paragraph（topic sentence → evidence → explanation）',
      '定 poster 的 future career 题目',
      '先列 3 个 credible sources，再动笔',
    ],
    vocab: [
      { term: 'body paragraph', meaning: '主体段' },
      { term: 'source-based', meaning: '基于资料的' },
      { term: 'integrate', meaning: '整合' },
      { term: 'poster', meaning: '海报' },
      { term: 'evidence', meaning: '证据' },
      { term: 'transition', meaning: '过渡' },
    ],
  },
  {
    week: 11,
    title: 'Cohesion + extended response + poster planning',
    rw: ['Cohesion and coherence in academic writing', 'Planning and writing an extended academic response (three paragraphs)'],
    ls: ['Planning an academic poster presentation', 'DEP vocabulary for oral presentations'],
    tasks: [
      '写一个 3 段的 extended response',
      '做一版 poster 版式草稿（A2/A3，标题 + 5 个问题）',
      '整理 10 个 presentation 词块',
    ],
    vocab: [
      { term: 'cohesion', meaning: '衔接' },
      { term: 'coherence', meaning: '连贯' },
      { term: 'extended response', meaning: '多段长回答' },
      { term: 'outline', meaning: '提纲' },
      { term: 'heading', meaning: '小标题' },
      { term: 'caption', meaning: '图表说明' },
    ],
  },
  {
    week: 12,
    title: 'Referencing revisited + poster delivery',
    rw: ['Critiquing and revisiting referencing', 'APA7 reference list check'],
    ls: ['Delivering the poster presentation and receiving feedback', 'Active listening practice and planning the EOS poster', 'DEP Prep - academic discussions (Q&A)'],
    tasks: [
      '按 APA7 把 poster 的 3 个来源排好',
      '自己计时讲一遍 3 分钟 poster',
      '准备 5 个可能被问到的问题和答法',
    ],
    vocab: [
      { term: 'reference list', meaning: '参考文献列表' },
      { term: 'in-text citation', meaning: '文内引用' },
      { term: 'Q&A', meaning: '问答环节' },
      { term: 'delivery', meaning: '呈现；演讲表达' },
      { term: 'rehearsal', meaning: '排练' },
      { term: 'non-verbal', meaning: '非语言的' },
    ],
  },
  {
    week: 13,
    title: 'Integrated reading-to-writing + EOS practice',
    rw: ['Guided integrated reading-to-writing practice', 'Timed source-based writing'],
    ls: ['EOS practice and receive feedback', 'DEP Prep - giving extended answers'],
    tasks: [
      '一篇阅读 + 一段写作连做，限时 50 分钟',
      '按 rubric 给自己打分，标出最弱的一项',
      '把 feedback 改成 3 条可执行动作',
    ],
    vocab: [
      { term: 'integrated task', meaning: '综合任务' },
      { term: 'synthesise', meaning: '综合（多来源）' },
      { term: 'source use', meaning: '资料使用' },
      { term: 'rubric', meaning: '评分标准' },
      { term: 'extended answer', meaning: '展开回答' },
      { term: 'self-assess', meaning: '自评' },
    ],
  },
  {
    week: 14,
    title: 'Timed writing + mock EOS poster',
    rw: ['Timed writing practice and feedback', 'EOS writing rehearsal'],
    ls: ['Mock EOS poster presentation', 'DEP Prep - speaking test preparation'],
    tasks: [
      '限时写 3 段 source-based response',
      '完整走一遍 poster 演讲 + Q&A',
      '把 EOS 评分表逐条对一遍',
    ],
    vocab: [
      { term: 'timed writing', meaning: '限时写作' },
      { term: 'mock exam', meaning: '模拟考试' },
      { term: 'feedback', meaning: '反馈' },
      { term: 'fluency', meaning: '流利度' },
      { term: 'accuracy', meaning: '准确度' },
      { term: 'time management', meaning: '时间管理' },
    ],
  },
  {
    week: 15,
    title: 'End-of-Semester Exam Week',
    rw: ['End-of-semester exam (reading + writing)', 'Reading and writing clinic and reflection (optional)'],
    ls: ['EOS poster presentation / speaking assessment', 'Listening and speaking clinic and reflection (optional)'],
    tasks: [
      '考前把 poster 和 3 个来源再核对一遍',
      '复习 W1–W14 的段落结构和引用格式',
      '考完写一条这学期英语学习的复盘',
    ],
    vocab: [
      { term: 'exam week', meaning: '考试周' },
      { term: 'reflection', meaning: '反思' },
      { term: 'self-assessment', meaning: '自评' },
      { term: 'clinic', meaning: '辅导课' },
      { term: 'next step', meaning: '下一步' },
      { term: 'goal', meaning: '目标' },
    ],
  },
];

export const HAINAN_ACW_WEEKS: HainanWeek[] = [
  {
    week: 1,
    title: "Computer Science Basics",
    rw: [
      "Read the week 1 slides/handout",
      "Write a short definition of computer science",
    ],
    ls: [
      "Discuss what computer science is",
      "Explain algorithms, binary and hardware/software",
    ],
    tasks: [
      "看 Week 1 slides",
      "完成课前词汇",
      "准备 2 分钟课堂讨论",
    ],
    vocab: [
      { term: "Algorithm", definition: "Algorithm is a step-by-step procedure or formula for solving a problem.", meaning: "算法是解决问题的一套分步流程或公式。" },
      { term: "Binary", definition: "The basic language of computers, consisting of 0s and 1s.", meaning: "计算机的基础语言，由 0 和 1 组成。" },
      { term: "Bit", definition: "A bit (binary digit) is the smallest unit of data that a computer can process and store.", meaning: "位（二进制数字）是计算机能够处理和存储的最小数据单位。" },
      { term: "Decimal", definition: "A number system consisting of 10 single-digit numbers or base-10 representation.", meaning: "一种由 10 个单数字组成的数制，也就是十进制表示法。" },
      { term: "Code", definition: "A system of symbols and rules used to represent instructions in a computer program.", meaning: "一套用于表示计算机程序指令的符号和规则系统。" },
      { term: "Hardware", definition: "The physical and electronic parts of a computer, rather than the instructions it follows (e.g., CPU, memory, hard drive)", meaning: "计算机的物理和电子部件，而不是它执行的指令（如 CPU、内存、硬盘）。" },
      { term: "Software", definition: "The instructions that control what a computer does; computer programs.", meaning: "控制计算机行为的指令；也就是计算机程序。" },
      { term: "Programming language", definition: "Programming language is a set of instructions used by developers to write programs that computers can understand and execute (e.g., Python, Java, C++).", meaning: "编程语言是开发者用来编写计算机能够理解和执行的程序的一套指令（如 Python、Java、C++）。" },
      { term: "Operating system", definition: "Operating system is the software that manages a computer’s hardware and software resources, providing services for computer programs (e.g., Windows, macOS, Linux).", meaning: "操作系统是管理计算机硬件和软件资源、为计算机程序提供服务的软件（如 Windows、macOS、Linux）。" },
    ],
  },
  {
    week: 2,
    title: "Hardware and Computer Components",
    rw: [
      "Read the hardware handout",
      "Label the main components",
    ],
    ls: [
      "Describe two interior computer components",
      "Explain what each component does",
    ],
    tasks: [
      "完成 Week 2 handout",
      "准备 2 分钟 “two interior components” 介绍",
      "整理 5 个硬件词",
    ],
    vocab: [
      { term: "Computer case", definition: "The plastic or metal housing that contains the computer's main parts such as the motherboard, hard drive, etc.", meaning: "容纳计算机主要部件（如主板、硬盘等）的塑料或金属外壳。" },
      { term: "Central processing unit (CPU)", definition: "The part of a computer that controls all the other parts of the system.", meaning: "计算机中控制系统所有其他部件的部分。" },
      { term: "Motherboard", definition: "The main board of a computer, containing all the circuits.", meaning: "计算机的主板，包含所有电路。" },
      { term: "Storage devices", definition: "Pieces of hardware that are primarily used for keeping data.", meaning: "主要用于保存数据的硬件设备。" },
      { term: "Random access memory (RAM)", definition: "The computer or laptop's short-term memory.", meaning: "计算机或笔记本电脑的短期记忆。" },
      { term: "Graphics processing unit (GPU)", definition: "A special type of processor used in computers and other devices that is designed to make them able to deal more quickly with graphics.", meaning: "一种用于计算机和其他设备的特殊处理器，旨在让它们更快速地处理图形。" },
      { term: "Power supply unit (PSU)", definition: "A device that provides energy to the computers.", meaning: "为计算机提供电能的设备。" },
      { term: "Input device", definition: "A piece of equipment that sends information to a primary device.", meaning: "将信息发送到主设备的设备。" },
      { term: "Output device", definition: "An object that can take information from a computer and show it to users.", meaning: "能够从计算机获取信息并展示给用户的设备。" },
      { term: "Cooling system", definition: "Devices, such as ventilators, that take the heat off the computer.", meaning: "风扇等用于带走计算机热量的设备。" },
    ],
  },
  {
    week: 3,
    title: "Operating Systems",
    rw: [
      "Read the OS slides",
      "Summarise the goals and functions of an OS",
    ],
    ls: [
      "Explain what an operating system does",
      "Give examples of OS tasks",
    ],
    tasks: [
      "看 OS slides",
      "列出 OS 的 4 个功能",
      "用 3 句话解释 file system",
    ],
    vocab: [
      { term: "System software", definition: "A type of computer program designed to run a computer's hardware and application programs.", meaning: "一种设计用于运行计算机硬件和应用程序的计算机程序。" },
      { term: "Execute", definition: "To make a computer program or instruction work.", meaning: "使计算机程序或指令运行。" },
      { term: "Interact", definition: "To communicate or word with a computer system or software.", meaning: "与计算机系统或软件进行通信或操作。" },
      { term: "User interface", definition: "The way in which the information on a computer, phone, etc. and instructions on how to use it are arranged on the screen and shown to the user.", meaning: "计算机、手机等设备上的信息以及使用说明在屏幕上排列并展示给用户的方式。" },
      { term: "Process management", definition: "The handling and control of active processes within a computer system.", meaning: "对计算机系统内活动进程的处理和控制。" },
      { term: "Intuitive environment", definition: "An interface that is easy to understand and use without prior knowledge.", meaning: "无需预先了解就能轻松理解和使用的界面。" },
      { term: "Interactive experience", definition: "The way users engage with a system in real-time.", meaning: "用户实时与系统互动的方式。" },
      { term: "Multitasking", definition: "The ability to run multiple tasks or programs simultaneously.", meaning: "同时运行多个任务或程序的能力。" },
      { term: "Seamless access", definition: "Smooth and uninterrupted entry to systems or services.", meaning: "顺畅、不间断地进入系统或使用服务。" },
      { term: "Personalisation options", definition: "Settings or features allowing users to customize a system to fit their preferences.", meaning: "允许用户按自己的偏好自定义系统的设置或功能。" },
    ],
  },
  {
    week: 4,
    title: "Programming Languages",
    rw: [
      "Read the programming language slides",
      "Compare two languages",
    ],
    ls: [
      "Explain what a programming language is",
      "Describe syntax and debugging",
    ],
    tasks: [
      "看 Week 4 slides",
      "写一个 3 句的 language comparison",
      "整理 5 个编程词",
    ],
    vocab: [
      { term: "Instruction", definition: "An order given to a computer processor by a computer program.", meaning: "计算机程序向处理器发出的命令。" },
      { term: "Syntax", definition: "The set of rules that dictate the structure and format of a programming language.", meaning: "规定编程语言结构和格式的一套规则。" },
      { term: "Binary code", definition: "Binary code is the basic language of computers, consisting of 0s and 1s.", meaning: "二进制代码是计算机的基础语言，由 0 和 1 组成。" },
      { term: "Machine code", definition: "The lowest-level programming language that a computer's processor can directly execute.", meaning: "计算机处理器能够直接执行的最低级编程语言。" },
      { term: "Interpreter", definition: "A tool that reads and executes code directly, line by line.", meaning: "直接逐行读取并执行代码的工具。" },
      { term: "Compiler", definition: "A tool that translates the entire source code of a program into machine code or bytecode before execution.", meaning: "在执行前将程序的全部源代码翻译成机器码或字节码的工具。" },
      { term: "Bytecode", definition: "An intermediate code that a virtual machine translates into machine code so a computer can run it.", meaning: "一种中间代码，由虚拟机翻译成机器码，以便计算机运行。" },
      { term: "Execute", definition: "To run a program or code so that the computer performs the tasks or operations defined by the code.", meaning: "使计算机程序或指令运行。" },
      { term: "Front-end", definition: "The part of a website or application that users interact with directly, including the design, layout, and elements like buttons, text, and images.", meaning: "网站或应用程序中用户直接交互的部分，包括设计、布局以及按钮、文本和图像等元素。" },
      { term: "Object-oriented programming (OOP)", definition: "A method of designing software where the focus is on creating objects that represent real-world entities.", meaning: "一种软件设计方法，重点在于创建代表现实世界实体的对象。" },
      { term: "Interpreted language", definition: "A type of programming language where code is executed line-by-line by an interpreter.", meaning: "一种由解释器逐行执行代码的编程语言。" },
      { term: "Compiled language", definition: "A programming language where the entire code is translated into machine code by a compiler before execution.", meaning: "一种在执行前由编译器将全部代码翻译成机器码的编程语言。" },
      { term: "Debugging", definition: "The process of identifying and fixing errors or problems in a computer program or code.", meaning: "识别并修复计算机程序或代码中错误或问题的过程。" },
    ],
  },
  {
    week: 5,
    title: "Data Structures",
    rw: [
      "Read the data structures slides",
      "Match structures to use cases",
    ],
    ls: [
      "Describe arrays, stacks, queues and trees",
      "Explain why data structures matter",
    ],
    tasks: [
      "看 Week 5 slides",
      "画一个 array / stack / queue 对比表",
      "准备一个 CS 讨论问题",
    ],
    vocab: [
      { term: "Array", definition: "A data structure that stores elements in contiguous memory locations, allowing random access and efficient manipulation of large data sets. It is used for tasks like mathematical operations, storing temperature readings, and image processing.", meaning: "一种将元素存储在连续内存位置中的数据结构，允许随机访问并高效处理大型数据集。它用于数学运算、存储温度读数和图像处理等任务。" },
      { term: "List", definition: "A flexible data structure where elements can be added, removed, or reordered easily. It is often used in applications like task management and social media feeds.", meaning: "一种灵活的数据结构，可以轻松添加、删除或重新排列元素。它常用于任务管理和社交媒体信息流等应用。" },
      { term: "Heap", definition: "A structure used to manage tasks or memory by organizing elements according to priority, making it efficient for priority queues.", meaning: "一种通过按优先级组织元素来管理任务或内存的结构，适合实现优先队列。" },
      { term: "Queue", definition: "A First-In-First-Out (FIFO) structure that manages tasks like printer jobs, chat messages, and game user actions, ensuring they are processed in the correct sequence.", meaning: "一种先进先出（FIFO）结构，用于管理打印任务、聊天消息和游戏用户操作等任务，确保它们按正确顺序处理。" },
      { term: "Tree", definition: "A hierarchical data structure useful for representing relationships or natural hierarchies. It is commonly used in file systems, AI decision making, and database indexing.", meaning: "一种分层数据结构，适合表示关系或自然层级。它常用于文件系统、AI 决策和数据库索引。" },
      { term: "Stack", definition: "A structure that stores data based on the Last-In-First-Out (LIFO) principle, making it ideal for undo/redo operations in text editors and maintaining browsing history.", meaning: "一种基于后进先出（LIFO）原则存储数据的结构，非常适合文本编辑器中的撤销/重做操作以及维护浏览历史。" },
      { term: "Graph", definition: "A structure used to track relationships or find paths, often found in social networks, recommendation engines, and pathfinding algorithms.", meaning: "一种用于追踪关系或寻找路径的结构，常见于社交网络、推荐引擎和寻路算法。" },
      { term: "Hash Table", definition: "A data structure that maps keys to storage locations using a hash function, allowing for fast lookups and is widely used in search engines, caching systems, and compilers.", meaning: "一种使用哈希函数将键映射到存储位置的数据结构，支持快速查找，广泛用于搜索引擎、缓存系统和编译器。" },
      { term: "Cache", definition: "A system that stores and manages recently accessed data in a small, fast memory to reduce the time the CPU spends fetching information from slower main memory.", meaning: "一种将最近访问的数据存储和管理在小型快速内存中的系统，以减少 CPU 从较慢主存获取信息的时间。" },
      { term: "Manipulate (Data)", definition: "The process of modifying, organizing, or processing data to achieve a desired result, such as sorting, searching, or inserting data.", meaning: "修改、组织或处理数据以获得预期结果的过程，例如排序、搜索或插入数据。" },
    ],
  },
  {
    week: 6,
    title: "Databases",
    rw: [
      "Read the database materials",
      "Explain tables, records and keys",
    ],
    ls: [
      "Discuss how databases are used in everyday apps",
      "Explain why data integrity matters",
    ],
    tasks: [
      "看 Week 6 materials",
      "列出 3 个日常数据库例子",
      "预习 Week 7 Computer Networks",
    ],
    vocab: [
      { term: "Database", definition: "An organised collection of structured information, or data, typically stored electronically in a computer system.", meaning: "一种有组织的信息或数据集合，通常以电子方式存储在计算机系统中。" },
      { term: "Autonomous databases", definition: "A cloud database that uses machine learning to automate database tuning, security, backups.", meaning: "一种使用机器学习自动完成数据库调优、安全和备份的云数据库。" },
      { term: "DBMS", definition: "A set of software programs for controlling the storage, retrieval, and modification of organized data in a computerised database.", meaning: "一组用于控制计算机化数据库中结构化数据的存储、检索和修改的软件程序。" },
      { term: "SQL", definition: "A programming language for storing and processing information in a relational database.", meaning: "一种用于在关系数据库中存储和处理信息的编程语言。" },
      { term: "NoSQL", definition: "An approach to database design that enables the storage and querying of data outside the traditional structures found in relational databases.", meaning: "一种数据库设计方法，使数据能够以关系数据库传统结构之外的方式存储和查询。" },
      { term: "Manipulate", definition: "The act of altering, handling, or processing data or systems in some way.", meaning: "以某种方式更改、处理或加工数据或系统的行为。" },
      { term: "Query", definition: "A request for information or data from a database or system.", meaning: "向数据库或系统请求信息或数据。" },
      { term: "Backup and recovery", definition: "The process of creating and storing copies of data that can be used to protect organizations against data loss.", meaning: "创建并存储数据副本的过程，用于保护组织免遭数据丢失。" },
      { term: "Transactions", definition: "A sequence of operations performed as a single, indivisible unit of work. Transactions are essential for ensuring data integrity and consistency.", meaning: "作为单一不可分割工作单元执行的一系列操作。事务对于确保数据完整性和一致性至关重要。" },
      { term: "Infrastructure", definition: "Foundational hardware, software, and network components that are essential for the operation and management of information systems and services.", meaning: "对信息系统和服务的运行与管理至关重要的基础硬件、软件和网络组件。" },
    ],
  },
  {
    week: 7,
    title: "Computer Networks",
    rw: [
      "Read the Week 7 networks slides",
      "Match network devices to their jobs",
    ],
    ls: [
      "Describe how data travels across a network",
      "Explain bandwidth vs latency",
    ],
    tasks: [
      "看 Week 7 slides 和 H5P 词卡",
      "画一张 LAN / WAN 对比图",
      "用 3 句话解释 router 和 switch 的区别",
    ],
    vocab: [
      { term: "Network", definition: "A system of interconnected devices that share information and resources.", meaning: "由多台设备互联、用来共享信息和资源的系统。" },
      { term: "Router", definition: "A device that directs data between different networks, ensuring it reaches the correct destination.", meaning: "在不同网络之间转发数据、把数据送到正确目的地的设备。" },
      { term: "Switch", definition: "A device that connects multiple devices within the same network to enable communication between them.", meaning: "在同一网络内连接多台设备、让它们互相通信的设备。" },
      { term: "Server", definition: "A powerful computer that stores data and provides services to other devices on the network.", meaning: "存储数据并给网络上其他设备提供服务的性能较强的计算机。" },
      { term: "Client", definition: "A device that requests services or information from a server within a network.", meaning: "向网络中的服务器请求服务或信息的设备。" },
      { term: "Workstation", definition: "A high-performance computer used for specialized tasks, often connected to a network for data sharing.", meaning: "用于专业任务的高性能计算机，通常接入网络共享数据。" },
      { term: "Protocol", definition: "A set of rules governing data exchange between devices in a network.", meaning: "规定网络中设备之间如何交换数据的一套规则。" },
      { term: "IP Address", definition: "A unique numerical label assigned to each device on a network to identify and locate it.", meaning: "分配给网络中每台设备、用于标识和定位它的唯一数字标签。" },
      { term: "Bandwidth", definition: "The maximum data transfer rate of a network or internet connection, measured in bits per second.", meaning: "网络或联网连接的最大数据传输速率，单位是比特每秒。" },
      { term: "Latency", definition: "The time delay between sending and receiving data over a network.", meaning: "数据在网络中发送和接收之间的时间延迟。" },
      { term: "Encryption", definition: "The process of converting data into a code to prevent unauthorized access.", meaning: "把数据转换成编码、防止未授权访问的过程。" },
      { term: "LAN", definition: "A network that connects devices within a small geographical area, such as a building or campus.", meaning: "连接一个较小地理范围（如一栋楼或校园）内设备的网络。" },
      { term: "WAN", definition: "A network that connects devices over large geographical areas, such as cities or countries.", meaning: "覆盖较大地理范围（如城市或国家）的设备网络。" },
      { term: "Ethernet", definition: "A common wired networking technology used for local area networks.", meaning: "用于局域网的一种常见有线联网技术。" },
    ],
  },
  {
    week: 8,
    title: "Web Development and Design",
    rw: [
      "Read the web development slides",
      "Tell front-end from back-end",
    ],
    ls: [
      "Describe how a web page is built",
      "Explain what an API does",
    ],
    tasks: [
      "看 Week 8 slides 和 H5P 词卡",
      "列一个网页的 front-end / back-end 分工表",
      "用 2 句话说明 API 在做什么",
    ],
    vocab: [
      { term: "HTML", definition: "A markup language used to define the structure of web pages.", meaning: "用来定义网页结构的标记语言。" },
      { term: "CSS", definition: "A computer language for laying out and structuring web pages.", meaning: "用来布局和排版网页的计算机语言。" },
      { term: "DOM", definition: "The structure and content of a document on the web.", meaning: "网页文档的结构与内容（文档对象模型）。" },
      { term: "Front-end", definition: "The look, design, or user experience of a website or application.", meaning: "网站或应用中用户看到的外观、设计和交互体验。" },
      { term: "Back-end", definition: "The database, server logic, or integration with third-party services that supports a website.", meaning: "支撑网站的数据库、服务器逻辑或第三方服务集成。" },
      { term: "Framework", definition: "A structure that provides a foundation for developing software applications.", meaning: "为开发软件应用提供基础结构的框架。" },
      { term: "API", definition: "A set of mechanisms that enable two software components to communicate with each other.", meaning: "让两个软件组件互相通信的一组机制。" },
      { term: "Web Development", definition: "The process of building and maintaining websites, focusing on both front-end (design) and back-end (functionality).", meaning: "构建和维护网站的过程，同时涉及前端（设计）和后端（功能）。" },
      { term: "Client", definition: "A person or device that uses the services provided by a server in a network.", meaning: "使用网络中服务器所提供服务的用户或设备。" },
      { term: "Server", definition: "A computer program that provides services to several computers connected in a network.", meaning: "向网络中多台计算机提供服务的计算机程序。" },
    ],
  },
  {
    week: 9,
    title: "Software Development",
    rw: [
      "Read the software development slides",
      "Put the development stages in order",
    ],
    ls: [
      "Explain requirement gathering to maintenance",
      "Give an example of testing",
    ],
    tasks: [
      "看 Week 9 slides 和 H5P 词卡",
      "把 SDLC 五个阶段排成一条流程",
      "每个阶段各写一句你会做什么",
    ],
    vocab: [
      { term: "Requirement gathering", definition: "The process of identifying and documenting the needs and expectations of a software project.", meaning: "识别并记录软件项目的需求和期望的过程。" },
      { term: "Design", definition: "To make or draw plans for something.", meaning: "为某物制定或绘制方案。" },
      { term: "Implementation", definition: "The act of starting to use a plan or system.", meaning: "开始启用某个计划或系统的行为。" },
      { term: "Testing", definition: "The process of using or trying something to see if it works, is suitable, obeys the rules, etc.", meaning: "试用某物以检验它是否可用、合适、符合规则的过程。" },
      { term: "Deployment", definition: "The process of releasing and installing software for use in a specific environment or system.", meaning: "把软件发布并安装到特定环境中使用的过程。" },
      { term: "Maintenance", definition: "The process of keeping or continuing something.", meaning: "保持或继续某事物的过程。" },
    ],
  },
  {
    week: 10,
    title: "Cybersecurity",
    rw: [
      "Read the cybersecurity slides",
      "Match each attack to a defence",
    ],
    ls: [
      "Explain why cybersecurity matters",
      "Describe phishing and malware",
    ],
    tasks: [
      "看 Week 10 slides 和 H5P 词卡",
      "给 3 种攻击各配一条防护措施",
      "用一个日常例子说明 data breach 的后果",
    ],
    vocab: [
      { term: "Cybersecurity", definition: "Protecting systems, networks, and programs from digital attacks.", meaning: "保护系统、网络和程序免受数字攻击。" },
      { term: "Hacker", definition: "A person who exploits weaknesses in computer systems or networks to gain unauthorized access.", meaning: "利用计算机系统或网络漏洞获取未授权访问的人。" },
      { term: "Data Breach", definition: "An incident where confidential information is accessed or released without authorization.", meaning: "机密信息被未经授权访问或泄露的事件。" },
      { term: "Firewall", definition: "A security system that monitors and controls incoming and outgoing network traffic.", meaning: "监控并控制进出网络流量的安全系统。" },
      { term: "Phishing", definition: "A type of cyberattack where fraudulent emails or messages are sent to steal sensitive information.", meaning: "通过发送诈骗邮件或消息窃取敏感信息的一类网络攻击。" },
      { term: "Malware", definition: "Malicious software designed to damage or gain unauthorized access to a system.", meaning: "旨在破坏系统或获取未授权访问的恶意软件。" },
      { term: "Man-in-the-Middle Attack", definition: "An attack where the hacker intercepts communication between two parties.", meaning: "攻击者截获通信双方之间通信的攻击。" },
      { term: "Password Attack", definition: "A method where attackers attempt to guess or crack passwords to gain access to a system.", meaning: "攻击者通过猜测或破解密码来获取系统访问权限的方法。" },
    ],
  },
  {
    week: 11,
    title: "Cloud Computing",
    rw: [
      "Read the cloud computing slides",
      "Compare IaaS, PaaS and SaaS",
    ],
    ls: [
      "Explain scalability and elasticity",
      "Describe public vs private deployment",
    ],
    tasks: [
      "看 Week 11 slides 和 H5P 词卡",
      "画一张 IaaS / PaaS / SaaS 分层图",
      "举 2 个你常用的云服务例子",
    ],
    vocab: [
      { term: "Cloud Computing", definition: "The practice of using a network of remote servers hosted on the internet to store, manage, and process data rather than using a local server or a personal computer.", meaning: "使用互联网上的远程服务器网络来存储、管理和处理数据，而不是用本地服务器或个人电脑。" },
      { term: "On-Demand Service", definition: "Services available as needed without requiring direct human intervention.", meaning: "需要时即可获得、无需直接人工干预的服务。" },
      { term: "Scalability", definition: "The ability of a system to handle a growing amount of work or its potential to accommodate growth.", meaning: "系统处理不断增长的工作量或容纳增长的能力。" },
      { term: "Elasticity", definition: "The ability to automatically increase or decrease resources as needed.", meaning: "按需自动增加或减少资源的能力。" },
      { term: "SaaS", definition: "A software distribution model in which applications are hosted by a service provider and made available to customers over the internet.", meaning: "由服务商托管应用、客户通过互联网使用的软件分发模式。" },
      { term: "PaaS", definition: "A cloud computing model that provides users with a platform allowing them to develop, run, and manage applications without dealing with the underlying infrastructure.", meaning: "为用户提供平台、让其无需管理底层基础设施即可开发、运行和管理应用的云计算模式。" },
      { term: "IaaS", definition: "A cloud computing model where virtualized computing resources are provided over the internet.", meaning: "通过互联网提供虚拟化计算资源的云计算模式。" },
      { term: "Virtualization", definition: "The process of creating a virtual version of something, such as an operating system, a server, a storage device, or network resources.", meaning: "为操作系统、服务器、存储设备或网络资源创建虚拟版本的过程。" },
      { term: "Multi-Tenancy", definition: "A software architecture where a single instance of a software application serves multiple customers (tenants), each with its own separate data and configuration.", meaning: "同一个软件实例服务多个客户（租户）、每个客户有独立数据和配置的软件架构。" },
      { term: "Cloud Security", definition: "The protection of data, applications, and infrastructure associated with cloud computing from threats and vulnerabilities.", meaning: "保护云计算相关的数据、应用和基础设施免受威胁和漏洞影响。" },
      { term: "Hybrid Cloud", definition: "A cloud computing environment that uses a mix of on-premises private cloud and public cloud services with orchestration between the platforms.", meaning: "混合使用本地私有云和公有云服务、并在两者之间做编排的云计算环境。" },
      { term: "Public Deployment", definition: "A cloud deployment model where services are hosted on a public cloud and available to the general public or a large industry group over the internet.", meaning: "服务托管在公有云上、通过互联网向公众或大型行业群体开放的云部署模式。" },
      { term: "Private Deployment", definition: "A cloud deployment model where services are hosted in a private environment, typically within an organization's own data centers, offering greater control over resources and security.", meaning: "服务托管在私有环境（通常是组织自己的数据中心）、对资源和安全有更强控制力的云部署模式。" },
    ],
  },
  {
    week: 12,
    title: "Artificial Intelligence",
    rw: [
      "Read the AI slides",
      "Explain machine learning in one paragraph",
    ],
    ls: [
      "Discuss AI in daily life",
      "Describe NLP and recommendation systems",
    ],
    tasks: [
      "看 Week 12 slides 和 H5P 词卡",
      "列 3 个你每天会遇到的 AI 功能",
      "用 3 句话说明 machine learning 和普通程序的区别",
    ],
    vocab: [
      { term: "Artificial Intelligence (AI)", definition: "The study and development of computer systems that can copy intelligent human behavior.", meaning: "研究和开发能够模仿人类智能行为的计算机系统。" },
      { term: "Machine Learning", definition: "A way for computers to learn from data and get better at tasks without being programmed for every detail.", meaning: "让计算机从数据中学习、无需为每个细节编程就能把任务做得更好的方法。" },
      { term: "Neural Networks", definition: "A type of machine learning model inspired by how the human brain works, used to recognize patterns and make decisions.", meaning: "受人类大脑工作方式启发的一类机器学习模型，用于识别模式并做决策。" },
      { term: "Algorithm", definition: "A set of steps or rules for solving a problem or performing a task.", meaning: "解决问题或完成任务的一套步骤或规则。" },
      { term: "Big Data", definition: "Very large and complex sets of data that can't be processed with traditional methods.", meaning: "传统方法无法处理的、规模极大且复杂的数据集。" },
      { term: "Automation", definition: "Using technology to perform tasks without human intervention.", meaning: "用技术在没有人工干预的情况下完成任务。" },
      { term: "Natural Language Processing (NLP)", definition: "A field of AI that enables computers to understand, interpret, and respond to human language.", meaning: "让计算机理解、解释并回应人类语言的人工智能领域。" },
      { term: "Recommendation System", definition: "An AI-based system that predicts a user's preferences and suggests items based on data analysis of past behavior.", meaning: "基于对过去行为的数据分析预测用户偏好并推荐内容的 AI 系统。" },
    ],
  },
  {
    week: 13,
    title: "Emerging Trends",
    rw: [
      "Read the emerging trends slides",
      "Pick one trend and explain its impact",
    ],
    ls: [
      "Discuss quantum computing, XR and IoT",
      "Explain blockchain in simple terms",
    ],
    tasks: [
      "看 Week 13 slides 和 H5P 词卡",
      "选一个趋势写 3 句 impact",
      "给 poster 补一个 ACW 概念",
    ],
    vocab: [
      { term: "Quantum Computing", definition: "A type of computing that uses quantum bits (qubits) to perform calculations more efficiently than traditional computing.", meaning: "使用量子比特（qubit）进行计算、比传统计算更高效的一类计算。" },
      { term: "Extended Reality (XR)", definition: "Technologies that either improve the real world with digital elements or create entirely virtual environments.", meaning: "用数字元素增强现实世界、或创建完全虚拟环境的技术。" },
      { term: "IoT", definition: "A network of physical objects embedded with sensors and connected to the internet.", meaning: "嵌入传感器并接入互联网的物理设备网络。" },
      { term: "5G", definition: "The fifth-generation technology standard for cellular networks that promises faster speeds and lower latency.", meaning: "第五代蜂窝网络技术标准，速度更快、延迟更低。" },
      { term: "Decentralised", definition: "Control being shared out rather than being in a central location.", meaning: "控制权被分散共享，而不是集中在某个中心位置。" },
      { term: "Edge Computing", definition: "The practice of processing data closer to the source of data collection rather than in a centralized data-processing warehouse.", meaning: "把数据处理放在离数据采集源头更近的地方，而不是集中式数据处理仓库。" },
      { term: "3D Printed Bodies", definition: "Objects, including complex structures, that are created layer by layer using 3D printing technology.", meaning: "用 3D 打印技术逐层制造的物体（包括复杂结构）。" },
      { term: "Blockchain", definition: "A decentralized digital ledger that records transactions across multiple computers securely.", meaning: "在多台计算机上安全记录交易的去中心化数字账本。" },
      { term: "Bandwidth Constraint", definition: "The limitation on the amount of data that can be transmitted.", meaning: "可传输数据量受到的限制。" },
    ],
  },
  {
    week: 14,
    title: "Assessment Preparation",
    rw: [
      "Review Weeks 1–13 vocabulary",
      "Draft the poster content",
    ],
    ls: [
      "Rehearse the 3–5 minute poster talk",
      "Prepare 1–2 Q&A answers",
    ],
    tasks: [
      "把 W1–W13 的词卡过一遍（优先 due）",
      "poster 内容按 5 个问题补齐",
      "计时试讲一次，控制在 3–5 分钟",
    ],
    // Cloud Campus 第 14–15 周没有词汇互动书，不硬凑新词。
    vocab: [],
  },
  {
    week: 15,
    title: "Poster Presentations",
    rw: [
      "Finalise the poster",
      "Check APA7 references",
    ],
    ls: [
      "Deliver the 3–5 minute poster presentation",
      "Answer 1–2 questions",
    ],
    tasks: [
      "提前把 poster 打印/上传好",
      "3 个 credible sources + APA7 引用再核一遍",
      "准备好 1–2 个问题的答法",
    ],
    vocab: [],
  },
];

export const HAINAN_EAP_ASSESSMENTS: HainanAssessment[] = [
  { id: 'participation', label: 'Participation', weight: '15%', detail: 'Attendance 5% + Class participation 5% + Cloud Campus 5%', hint: '每周课前/课后活动都算。' },
  { id: 'mos-speaking', label: 'MOS Speaking', weight: '10%', detail: '1 分钟准备 + 1-2 分钟回答；随机抽一张口语卡。', hint: '重点练 32 张 MOS 卡。' },
  { id: 'mos-exam', label: 'MOS Exam', weight: '25%', detail: 'Reading 30 + Listening 30 + Source-based writing 40。', hint: '阅读 40 分钟 / 听力 20 分钟 / 写作 50 分钟。' },
  { id: 'eos-speaking', label: 'EOS Speaking', weight: '20%', detail: 'Individual Discipline-Based Poster Presentation: Future Careers，3-5 分钟 + 1-2 问。', hint: 'Poster 需要 3 个 credible sources + APA7。' },
  { id: 'eos-exam', label: 'EOS Exam', weight: '30%', detail: 'Reading 30 + Listening 20 + 3 段 source-based writing 50。', hint: '总 120 分钟。' },
];

export const HAINAN_ACW_NOTE =
  'ACW 没有单独考试；它服务于 ALC1 End-of-Semester Speaking Assessment 的 Individual Poster Presentation（占 ALC1 总成绩 20%）。';

export const HAINAN_MOS = {
  title: 'ALC1 MOS Mock',
  subtitle: 'Reading 40 min · Listening 20 min · Writing 50 min',
  readingPages: [3, 4, 5, 6, 7, 8, 9],
  listeningPages: [10, 11, 12],
  writingPage: 13,
  readingCount: 25,
  listeningCount: 20,
  writingPrompt: 'Individuals can make an important difference in addressing climate change. What do you think?',
  sources: [
    'Filonchyk et al. (2024)',
    'Tan-Soo et al. (2023)',
    'Hampton & Whitmarsh (2023)',
  ],
  minWords: 130,
  maxWords: 150,
};
