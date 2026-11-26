import assert from 'node:assert/strict';
import test from 'node:test';
import type { LanguageCard } from '../src/shared/types.ts';
import { appendDueLearningCards } from '../src/shared/languageQueue.ts';
import { resolveLanguageView } from '../src/renderer/src/components/languageView.ts';

const phrasebank = { id: 'phrasebank', kind: 'phrase' } as const;
const cet4 = { id: 'cet4', kind: 'word' } as const;

test('课程优先：句式页选 EAP/ACW 时不显示句式工作台', () => {
  const view = resolveLanguageView({ course: 'eap', deck: phrasebank });
  assert.equal(view.showPhrasebank, false);
  assert.equal(view.isPhrasebankDeck, true);

  const acw = resolveLanguageView({ course: 'acw', deck: phrasebank });
  assert.equal(acw.showPhrasebank, false);
});

test('没有课程时，句式小词表显示工作台', () => {
  const view = resolveLanguageView({ course: null, deck: phrasebank });
  assert.equal(view.showPhrasebank, true);
  assert.equal(view.isPhraseDeck, true);
});

test('普通词表不显示句式工作台；切回课程为 null 后恢复', () => {
  assert.equal(resolveLanguageView({ course: null, deck: cet4 }).showPhrasebank, false);
  assert.equal(resolveLanguageView({ course: null, deck: null }).showPhrasebank, false);
  assert.equal(resolveLanguageView({ course: null, deck: phrasebank }).showPhrasebank, true);
});

test('到期学习卡只追加游标之后没有的卡；游标之前重学可再追加', () => {
  const card = (id: string): LanguageCard => ({ id }) as LanguageCard;
  const a = card('a');
  const b = card('b');
  const c = card('c');

  assert.deepEqual(
    appendDueLearningCards([a, b], 0, [b, c]).map((item) => item.id),
    ['a', 'b', 'c'],
  );
  // a 已经看过；它重新变成 learning 到期时可以再排一次。
  assert.deepEqual(
    appendDueLearningCards([a, b], 1, [a, c]).map((item) => item.id),
    ['a', 'b', 'a', 'c'],
  );
  assert.deepEqual(appendDueLearningCards([], 0, [a]).map((item) => item.id), ['a']);
});
