/**
 * 海南预科课程（EAP / ACW）的静态课程地图。
 *
 * 这里只放课程结构、周主题、任务和词汇，不放老师的原题/答案；
 * 原题与音频走 data/hainan 的本地私有快照，答案键只在服务端。
 */

export type HainanCourseId = 'eap' | 'acw';

/** 当前教学周；用户 2026-11-08 确认是第 5 周。 */
export const HAINAN_CURRENT_WEEK = 5;

export interface HainanVocab {
  term: string;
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
];

export const HAINAN_ACW_WEEKS: HainanWeek[] = [
  {
    week: 1,
    title: 'Computer Science Basics',
    rw: ['Read the week 1 slides/handout', 'Write a short definition of computer science'],
    ls: ['Discuss what computer science is', 'Explain algorithms, binary and hardware/software'],
    tasks: ['看 Week 1 slides', '完成课前词汇', '准备 2 分钟课堂讨论'],
    vocab: [
      { term: 'computer science', meaning: '计算机科学' },
      { term: 'algorithm', meaning: '算法' },
      { term: 'binary', meaning: '二进制' },
      { term: 'hardware', meaning: '硬件' },
      { term: 'software', meaning: '软件' },
      { term: 'program', meaning: '程序' },
    ],
  },
  {
    week: 2,
    title: 'Hardware and Computer Components',
    rw: ['Read the hardware handout', 'Label the main components'],
    ls: ['Describe two interior computer components', 'Explain what each component does'],
    tasks: ['完成 Week 2 handout', '准备 2 分钟 “two interior components” 介绍', '整理 5 个硬件词'],
    vocab: [
      { term: 'CPU', meaning: '中央处理器' },
      { term: 'RAM', meaning: '内存' },
      { term: 'motherboard', meaning: '主板' },
      { term: 'GPU', meaning: '图形处理器' },
      { term: 'storage', meaning: '存储' },
      { term: 'component', meaning: '组件' },
    ],
  },
  {
    week: 3,
    title: 'Operating Systems',
    rw: ['Read the OS slides', 'Summarise the goals and functions of an OS'],
    ls: ['Explain what an operating system does', 'Give examples of OS tasks'],
    tasks: ['看 OS slides', '列出 OS 的 4 个功能', '用 3 句话解释 file system'],
    vocab: [
      { term: 'operating system', meaning: '操作系统' },
      { term: 'file system', meaning: '文件系统' },
      { term: 'process', meaning: '进程' },
      { term: 'memory management', meaning: '内存管理' },
      { term: 'user interface', meaning: '用户界面' },
      { term: 'driver', meaning: '驱动程序' },
    ],
  },
  {
    week: 4,
    title: 'Programming Languages',
    rw: ['Read the programming language slides', 'Compare two languages'],
    ls: ['Explain what a programming language is', 'Describe syntax and debugging'],
    tasks: ['看 Week 4 slides', '写一个 3 句的 language comparison', '整理 5 个编程词'],
    vocab: [
      { term: 'syntax', meaning: '语法' },
      { term: 'compiler', meaning: '编译器' },
      { term: 'interpreter', meaning: '解释器' },
      { term: 'variable', meaning: '变量' },
      { term: 'function', meaning: '函数' },
      { term: 'debugging', meaning: '调试' },
    ],
  },
  {
    week: 5,
    title: 'Data Structures',
    rw: ['Read the data structures slides', 'Match structures to use cases'],
    ls: ['Describe arrays, stacks, queues and trees', 'Explain why data structures matter'],
    tasks: ['看 Week 5 slides', '画一个 array / stack / queue 对比表', '准备一个 CS 讨论问题'],
    vocab: [
      { term: 'data structure', meaning: '数据结构' },
      { term: 'array', meaning: '数组' },
      { term: 'linked list', meaning: '链表' },
      { term: 'stack', meaning: '栈' },
      { term: 'queue', meaning: '队列' },
      { term: 'tree', meaning: '树' },
    ],
  },
  {
    week: 6,
    title: 'Databases',
    rw: ['Read the database materials', 'Explain tables, records and keys'],
    ls: ['Discuss how databases are used in everyday apps', 'Explain why data integrity matters'],
    tasks: ['看 Week 6 materials', '列出 3 个日常数据库例子', '预习 Week 7 Computer Networks'],
    vocab: [
      { term: 'database', meaning: '数据库' },
      { term: 'table', meaning: '表' },
      { term: 'record', meaning: '记录' },
      { term: 'field', meaning: '字段' },
      { term: 'primary key', meaning: '主键' },
      { term: 'query', meaning: '查询' },
    ],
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
