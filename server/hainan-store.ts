import fs from 'node:fs';
import path from 'node:path';
import type {
  HainanMosAttempt,
  HainanMosState,
} from '../src/shared/hainan.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';

/**
 * 海南课程的本地进度：MOS 模考记录、写作草稿、评估日期/成绩。
 *
 * 内容很少，用 JSON 就够；和课程资料一起放在 data/hainan，私有不提交。
 */

const EMPTY: HainanMosState = {
  attempts: [],
  draft: '',
  writingText: '',
  assessments: {},
};

export class HainanStore {
  private readonly file: string;
  private state: HainanMosState;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'hainan', 'progress.json');
    this.state = this.load();
  }

  private load(): HainanMosState {
    if (!fs.existsSync(this.file)) return { ...EMPTY, assessments: {} };
    const raw = readJsonFile<Partial<HainanMosState>>(this.file, {});
    return {
      attempts: Array.isArray(raw.attempts) ? raw.attempts.slice(0, 50) : [],
      draft: typeof raw.draft === 'string' ? raw.draft : '',
      writingText: typeof raw.writingText === 'string' ? raw.writingText : '',
      assessments:
        raw.assessments && typeof raw.assessments === 'object' ? raw.assessments : {},
    };
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    writeJsonAtomic(this.file, this.state);
  }

  snapshot(): HainanMosState {
    return {
      attempts: [...this.state.attempts],
      draft: this.state.draft,
      writingText: this.state.writingText,
      assessments: { ...this.state.assessments },
    };
  }

  saveAttempt(attempt: HainanMosAttempt): void {
    this.state.attempts = [attempt, ...this.state.attempts].slice(0, 50);
    this.persist();
  }

  saveDraft(text: string): void {
    this.state.draft = String(text ?? '').slice(0, 20_000);
    this.persist();
  }

  saveWriting(text: string): void {
    this.state.writingText = String(text ?? '').slice(0, 20_000);
    this.persist();
  }

  saveAssessment(id: string, date: string, score: string): void {
    const key = String(id ?? '').trim().slice(0, 60);
    if (!key) return;
    this.state.assessments = {
      ...this.state.assessments,
      [key]: {
        date: String(date ?? '').slice(0, 40),
        score: String(score ?? '').slice(0, 40),
      },
    };
    this.persist();
  }
}
