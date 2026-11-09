import type { LanguageDeck } from '@shared/types';

export interface LanguageViewInput {
  /** EAP/ACW 课程模块是本地 UI 状态，不写 settings.deck。 */
  course: 'eap' | 'acw' | null;
  deck: Pick<LanguageDeck, 'id' | 'kind'> | null;
}

export interface LanguageView {
  /** 当前 deck 就是句式小词表。 */
  isPhrasebankDeck: boolean;
  /** 是否渲染句式工作台：课程优先，句式页只改 course 不改 deck。 */
  showPhrasebank: boolean;
  /** 是否是句式类词表（kind='phrase'），词卡分支还会用到。 */
  isPhraseDeck: boolean;
}

/**
 * 外语房间的“当前该显示哪个面板”的唯一判断。
 * 这里必须是课程优先：course 不写 settings.deck，若先判断句式页，
 * 在句式页选 EAP/ACW 就只会换下拉、主面板不动（2026-11-09 的录屏 bug）。
 */
export function resolveLanguageView(input: LanguageViewInput): LanguageView {
  const isPhrasebankDeck = input.deck?.id === 'phrasebank';
  return {
    isPhrasebankDeck,
    showPhrasebank: !input.course && isPhrasebankDeck,
    isPhraseDeck: input.deck?.kind === 'phrase',
  };
}
