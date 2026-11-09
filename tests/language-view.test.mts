import assert from 'node:assert/strict';
import test from 'node:test';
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
