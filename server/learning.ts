import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { atomicWriteFile } from './json-file.ts';
import type {
  ExperienceStage,
  ExperienceUpdateInput,
  ExperienceZone,
  FeedbackInput,
  LearningConsolidateResult,
  LearningExperience,
  LearningMoment,
  LearningSnapshot,
  LabSettings,
} from '../src/shared/types.ts';

const MAX_MOMENTS = 30;
const MAX_CANDIDATES = 3;
const MAX_ACTIVE = 8;
const MAX_TEXT = 60;
const MAX_TRIGGER = 80;
const MAX_USER_TEXT = 2000;
const MAX_REPLY = 4000;
const MAX_EDIT = 2000;
const MAX_AGE_DAYS = 90;

function clamp(value: unknown, maxLength: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLength);
}

function normalizeText(value: string): string {
  return value.replace(/[\s，。！？、；：,.!?;:'"“”‘’（）()]/g, '').toLowerCase();
}

/**
 * Phase 0 的敏感内容底线：心理咨询/危机/性内容默认不进入学习。
 * 这是关键词级的粗筛，不是完整分类器；第三人隐私/“不被看见”还没实现。
 */
const SENSITIVE_PATTERNS = [
  /自杀|自残|不想活|不想活了|伤害自己|遗书|结束生命/,
  /性行为|做爱|裸体|裸照|床戏|生殖器|高潮|插入/,
  /心理咨询|抑郁症|焦虑症|确诊|吃药/,
];

export function isSensitiveFeedback(input: FeedbackInput): boolean {
  const text = `${input.userText}\n${input.reply}\n${input.userEdit ?? ''}`;
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(text));
}

function signalLabel(signal: LearningMoment['signal']): string {
  return (
    {
      like: '像',
      neutral: '一般',
      dislike: '不像',
      regenerate: '重生成',
      edit: '改写',
    }[signal] ?? signal
  );
}

function preferenceLabel(preference: LearningMoment['preference']): string {
  return (
    {
      original: '原版',
      alternative: '新版',
      neither: '都不像',
    }[preference ?? 'neither'] ?? '未选'
  );
}

function zoneLabel(zone: ExperienceZone): string {
  return { golden: '有效', warning: '踩坑', preference: '偏好' }[zone] ?? zone;
}

export class LearningStore {
  private readonly dir: string;
  private readonly momentsFile: string;
  private readonly experiencesFile: string;
  private lastPruneDay = '';

  constructor(dir: string) {
    this.dir = dir;
    this.momentsFile = path.join(dir, 'moments.jsonl');
    this.experiencesFile = path.join(dir, 'experiences.json');
  }

  ensure(): void {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  /** 学习时刻默认保留 90 天；启动/每天第一次写入时清理一次，避免无限增长。 */
  prune(maxAgeDays = MAX_AGE_DAYS): void {
    try {
      if (!fs.existsSync(this.momentsFile)) return;
      const cutoff = Date.now() - maxAgeDays * 86400000;
      const lines = fs
        .readFileSync(this.momentsFile, 'utf8')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .filter(Boolean);
      const kept = lines.filter((line) => {
        try {
          const moment = JSON.parse(line) as LearningMoment;
          const time = Date.parse(moment.createdAt);
          return Number.isFinite(time) && time >= cutoff;
        } catch {
          return false;
        }
      });
      if (kept.length !== lines.length) {
        atomicWriteFile(this.momentsFile, kept.length ? `${kept.join('\n')}\n` : '');
      }
    } catch {
      // 清理失败不阻塞反馈；下次再试。
    }
  }

  private maybePrune(): void {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    if (day === this.lastPruneDay) return;
    this.lastPruneDay = day;
    this.prune();
  }

  private writeExperiences(items: LearningExperience[]): void {
    this.ensure();
    atomicWriteFile(this.experiencesFile, `${JSON.stringify(items, null, 2)}\n`);
  }

  appendMoment(input: FeedbackInput): LearningMoment {
    this.ensure();
    this.maybePrune();
    const signal: LearningMoment['signal'] = (
      ['like', 'neutral', 'dislike', 'regenerate', 'edit'] as const
    ).includes(input.signal)
      ? input.signal
      : 'neutral';
    const preference =
      input.preference === 'original' ||
      input.preference === 'alternative' ||
      input.preference === 'neither'
        ? input.preference
        : undefined;
    const alternativeReply = clamp(input.alternativeReply, MAX_REPLY);
    const moment: LearningMoment = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      userText: clamp(input.userText, MAX_USER_TEXT),
      reply: clamp(input.reply, MAX_REPLY),
      signal,
      reasonTags: (input.reasonTags ?? [])
        .map((tag) => clamp(tag, 20))
        .filter(Boolean)
        .slice(0, 6),
      ...(clamp(input.userEdit, MAX_EDIT) ? { userEdit: clamp(input.userEdit, MAX_EDIT) } : {}),
      ...(alternativeReply ? { alternativeReply } : {}),
      ...(preference && alternativeReply ? { preference } : {}),
    };
    fs.appendFileSync(this.momentsFile, `${JSON.stringify(moment)}\n`, 'utf8');
    return moment;
  }

  listMoments(limit = MAX_MOMENTS): LearningMoment[] {
    try {
      if (!fs.existsSync(this.momentsFile)) return [];
      const lines = fs
        .readFileSync(this.momentsFile, 'utf8')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(-Math.max(1, Math.min(limit, 200)));
      return lines
        .map((line) => {
          try {
            return JSON.parse(line) as LearningMoment;
          } catch {
            return null;
          }
        })
        .filter((item): item is LearningMoment => Boolean(item?.id && item?.reply));
    } catch {
      return [];
    }
  }

  countMoments(): number {
    try {
      if (!fs.existsSync(this.momentsFile)) return 0;
      return fs
        .readFileSync(this.momentsFile, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean).length;
    } catch {
      return 0;
    }
  }

  listExperiences(): LearningExperience[] {
    try {
      if (!fs.existsSync(this.experiencesFile)) return [];
      const text = fs.readFileSync(this.experiencesFile, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(text) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item): item is LearningExperience => {
        const experience = item as Partial<LearningExperience>;
        return Boolean(experience?.id && experience?.text);
      });
    } catch {
      return [];
    }
  }

  activeExperiences(limit = 5): LearningExperience[] {
    return this.listExperiences()
      .filter((experience) => experience.status === 'active')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.max(1, Math.min(limit, MAX_ACTIVE)));
  }

  snapshot(): LearningSnapshot {
    const experiences = this.listExperiences();
    return {
      experiences,
      momentsCount: this.countMoments(),
      activeCount: experiences.filter((experience) => experience.status === 'active').length,
    };
  }

  addCandidates(
    candidates: Array<{
      text: string;
      zone: ExperienceZone;
      stage: ExperienceStage;
      trigger: string;
      provenance: string[];
    }>,
  ): LearningExperience[] {
    const existing = this.listExperiences();
    const seen = new Set(existing.map((experience) => normalizeText(experience.text)));
    const now = new Date().toISOString();
    const added: LearningExperience[] = [];
    for (const candidate of candidates) {
      const key = normalizeText(candidate.text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      added.push({
        id: randomUUID(),
        text: candidate.text,
        zone: candidate.zone,
        stage: candidate.stage,
        trigger: candidate.trigger,
        evidence: candidate.provenance.length,
        win: 0,
        harm: 0,
        status: 'candidate',
        source: 'judge',
        provenance: candidate.provenance,
        createdAt: now,
        updatedAt: now,
      });
      if (added.length >= MAX_CANDIDATES) break;
    }
    if (added.length) this.writeExperiences([...existing, ...added]);
    return added;
  }

  update(input: ExperienceUpdateInput): LearningSnapshot {
    const existing = this.listExperiences();
    const target = existing.find((experience) => experience.id === input.id);
    if (!target) throw new Error('这条经验不存在。');
    const now = new Date().toISOString();

    if (input.action === 'delete') {
      this.writeExperiences(existing.filter((experience) => experience.id !== input.id));
      return this.snapshot();
    }

    if (input.action === 'activate') {
      if (
        target.status !== 'active' &&
        existing.filter((experience) => experience.status === 'active').length >= MAX_ACTIVE
      ) {
        throw new Error(`同时生效最多 ${MAX_ACTIVE} 条；先停用一条再收下。`);
      }
      target.status = 'active';
      target.updatedAt = now;
    } else if (input.action === 'retire') {
      target.status = 'retired';
      target.updatedAt = now;
    } else if (input.action === 'edit') {
      const text = clamp(input.text, MAX_TEXT);
      if (text.length < 4) throw new Error('经验至少要有一句完整的话。');
      target.text = text;
      target.updatedAt = now;
    }

    this.writeExperiences(existing);
    return this.snapshot();
  }
}

export function buildConsolidationPrompt(input: {
  personaText: string;
  settings: LabSettings;
  moments: LearningMoment[];
  existing: LearningExperience[];
}): string {
  const momentLines = input.moments
    .map((moment, index) => {
      const lines = [`#${index + 1} id=${moment.id}`, `用户：${moment.userText.slice(0, 400)}`];
      if (moment.alternativeReply) {
        lines.push(
          `原版：${moment.reply.slice(0, 600)}`,
          `新版：${moment.alternativeReply.slice(0, 600)}`,
          `用户选：${preferenceLabel(moment.preference)}`,
        );
      } else {
        lines.push(`他：${moment.reply.slice(0, 600)}`);
      }
      lines.push(
        `反馈：${signalLabel(moment.signal)}${
          moment.reasonTags.length ? `（${moment.reasonTags.join('、')}）` : ''
        }`,
      );
      if (moment.userEdit) lines.push(`用户改写：${moment.userEdit.slice(0, 300)}`);
      return lines.join('\n');
    })
    .join('\n\n');

  const existingLines = input.existing.length
    ? input.existing
        .map(
          (experience) =>
            `- [${zoneLabel(experience.zone)}] ${experience.text}（适用：${experience.trigger}）`,
        )
        .join('\n')
    : '（空）';

  return [
    '你是“他”的复盘者。下面是最近的学习时刻：用户说了什么、他回了什么、用户反馈和原因。',
    '请从这些时刻里提炼 0–3 条可复用的经验，让他下次更像自己、更会聊，而不是更讨好。',
    '',
    '【硬要求】',
    '- 每条经验 ≤40 字，写“怎么做”的策略，不写具体台词。',
    '- 不写用户的事实/隐私（事实进记忆，不进经验库）；不写“用户喜欢 X”这种没有证据的泛化。',
    '- 只在有对比（至少一条“不像/重生成/改写”或至少两种不同反馈）时才提炼；全是“像”就返回空数组。',
    '- 有“原版/新版”对比时，先说明 winner 为什么更像他、loser 差在哪个决策点；只从有明确 winner 的对比提炼经验；“都不像”只作为 warning，不假设哪版更好。',
    '- 不要重复已有经验；如果只是换说法，返回空数组。',
    '- 每条经验给一个 trigger：一句话说明什么时候适用。',
    '- zone：golden=有效做法，warning=踩坑，preference=用户互动偏好。',
    '- stage：checkin / comfort / plan / repair / playful / closing。',
    '- sourceMomentIds：必须从下面的 id 里选，最多 5 个；没有对应 id 的经验不要输出。',
    '',
    '【他的人设（只用来判断“像不像他”，不要复述）】',
    input.personaText.slice(0, 6000),
    '',
    `【关系】${input.settings.relationship}；【他的名字】${input.settings.aiName}`,
    '',
    '【已有经验】',
    existingLines,
    '',
    '【学习时刻】',
    momentLines,
    '',
    '【输出 JSON】',
    '{"experiences":[{"text":"...","zone":"golden|warning|preference","stage":"checkin|comfort|plan|repair|playful|closing","trigger":"...","sourceMomentIds":["id1"]}]}',
    '只输出 JSON，不要 markdown，不要解释。没有可提炼的就输出 {"experiences":[]}。',
  ].join('\n');
}

function parseStage(value: unknown): ExperienceStage {
  const stages: ExperienceStage[] = ['checkin', 'comfort', 'plan', 'repair', 'playful', 'closing'];
  return stages.includes(value as ExperienceStage) ? (value as ExperienceStage) : 'comfort';
}

function parseZone(value: unknown): ExperienceZone {
  const zones: ExperienceZone[] = ['golden', 'warning', 'preference'];
  return zones.includes(value as ExperienceZone) ? (value as ExperienceZone) : 'golden';
}

function parseJson(raw: string): unknown {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('模型没有返回可解析的 JSON。');
    return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
  }
}

export function parseExperienceCandidates(
  raw: string,
  moments: LearningMoment[],
  existing: LearningExperience[],
): Array<{
  text: string;
  zone: ExperienceZone;
  stage: ExperienceStage;
  trigger: string;
  provenance: string[];
}> {
  const parsed = parseJson(raw) as { experiences?: unknown };
  if (!Array.isArray(parsed.experiences)) return [];
  const validIds = new Set(moments.map((moment) => moment.id));
  const seen = new Set(existing.map((experience) => normalizeText(experience.text)));
  const candidates: Array<{
    text: string;
    zone: ExperienceZone;
    stage: ExperienceStage;
    trigger: string;
    provenance: string[];
  }> = [];

  for (const item of parsed.experiences) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const text = clamp(record.text, MAX_TEXT);
    if (text.length < 4) continue;
    const key = normalizeText(text);
    if (!key || seen.has(key)) continue;
    const provenance = Array.isArray(record.sourceMomentIds)
      ? record.sourceMomentIds.map((id) => String(id)).filter((id) => validIds.has(id)).slice(0, 5)
      : [];
    if (!provenance.length) continue;
    seen.add(key);
    candidates.push({
      text,
      zone: parseZone(record.zone),
      stage: parseStage(record.stage),
      trigger: clamp(record.trigger, MAX_TRIGGER) || '相关情境',
      provenance,
    });
    if (candidates.length >= MAX_CANDIDATES) break;
  }
  return candidates;
}

export async function consolidateLearning(input: {
  store: LearningStore;
  personaText: string;
  settings: LabSettings;
  complete: (prompt: string) => Promise<string>;
}): Promise<LearningConsolidateResult> {
  const moments = input.store.listMoments(MAX_MOMENTS);
  if (moments.length < 3) {
    return { candidates: [], message: '至少攒 3 条学习时刻再整理；现在还不够。' };
  }
  const hasContrast =
    moments.some((moment) => moment.signal !== 'like') ||
    new Set(moments.map((moment) => moment.signal)).size >= 2;
  if (!hasContrast) {
    return {
      candidates: [],
      message: '这组反馈全是“像”，缺少对比；先攒一些“不像/重生成/改写”再整理。',
    };
  }

  const existing = input.store.listExperiences();
  const raw = await input.complete(
    buildConsolidationPrompt({
      personaText: input.personaText,
      settings: input.settings,
      moments,
      existing,
    }),
  );
  const candidates = parseExperienceCandidates(raw, moments, existing);
  const added = input.store.addCandidates(candidates);
  return {
    candidates: added,
    message: added.length
      ? `整理了 ${added.length} 条候选；去“磨合”里确认后才生效。`
      : '这次没有新的经验（可能是重复，或对比还不够）。',
  };
}
