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

/** 当前教学周；用户 2026-11-08 确认是第 5 周。 */
export const HAINAN_CURRENT_WEEK = 5;

/** 课程只排到第 6 周；教学周统一用它做上下界。 */
export const HAINAN_WEEK_COUNT = 6;

/** 第 5 周的周一；用这一天做锚点，避免学期开始日不确定时算错。 */
export const HAINAN_WEEK5_START = '2026-11-02';

/** 相对第 5 周锚点算原始周次；学期外会超出 1–6，返回 null 交给调用方决定。 */
function rawHainanWeek(value: Date | string): number | null {
  const date = value instanceof Date ? value : new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return null;
  const anchor = new Date(`${HAINAN_WEEK5_START}T12:00:00`);
  const day = (item: Date): number =>
    Date.UTC(item.getFullYear(), item.getMonth(), item.getDate());
  const diffDays = Math.floor((day(date) - day(anchor)) / 86_400_000);
  return HAINAN_CURRENT_WEEK + Math.floor(diffDays / 7);
}

/** 把日历上的某一天换算成教学周；超出 1–6 时夹到边界（用于显示）。 */
export function hainanWeekForDate(value: Date | string): number {
  const raw = rawHainanWeek(value);
  if (raw === null) return HAINAN_CURRENT_WEEK;
  return Math.max(1, Math.min(HAINAN_WEEK_COUNT, raw));
}

/** 只有落在 1–6 教学周内的日期才返回周次；学期外返回 null，避免把课程周钉死。 */
export function hainanWeekInTerm(value: Date | string): number | null {
  const raw = rawHainanWeek(value);
  if (raw === null || raw < 1 || raw > HAINAN_WEEK_COUNT) return null;
  return raw;
}

/** 当前日期对应的教学周；学期结束后夹在第 6 周。 */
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
