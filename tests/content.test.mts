import assert from 'node:assert/strict';
import test from 'node:test';
import { ContentPackSchema, contentCatalog } from '../server/content/catalog.ts';

test('内容包目录：字段完整、id 唯一、来源/许可/入口齐全', () => {
  const packs = contentCatalog();
  assert.ok(packs.length >= 29);
  assert.equal(new Set(packs.map((pack) => pack.id)).size, packs.length);

  for (const pack of packs) {
    assert.doesNotThrow(() => ContentPackSchema.parse(pack));
    assert.ok(pack.title.trim());
    assert.ok(pack.source.trim());
    assert.ok(pack.license.trim());
    assert.ok(pack.entriesPath.trim());
  }
});

test('内容包目录：雅思/句式/日语/海南的许可与隐藏标记正确', () => {
  const packs = contentCatalog();
  const ielts = packs.find((pack) => pack.id === 'deck:ielts');
  assert.equal(ielts?.kind, 'deck');
  assert.equal(ielts?.license, 'MIT');
  assert.match(ielts?.source ?? '', /ielts-vocabulary/);

  const phrasebank = packs.find((pack) => pack.id === 'deck:phrasebank');
  assert.equal(phrasebank?.kind, 'phrasebank');
  assert.match(phrasebank?.license ?? '', /Manchester/);

  const japanese = packs.find((pack) => pack.id === 'deck:ja-n5');
  assert.equal(japanese?.language, 'ja');

  const hainanDeck = packs.find((pack) => pack.id === 'deck:hainan-eap-w1');
  assert.equal(hainanDeck?.hidden, true);
  assert.match(hainanDeck?.entriesPath ?? '', /src\/shared\/hainan\.ts/);
});

test('内容包目录：EAP/ACW 各 15 周课程都注册了', () => {
  const courses = contentCatalog().filter((pack) => pack.kind === 'course');
  assert.equal(courses.length, 30);
  assert.ok(courses.some((pack) => pack.id === 'course:eap-w1'));
  assert.ok(courses.some((pack) => pack.id === 'course:acw-w6'));
  assert.ok(courses.some((pack) => pack.id === 'course:acw-w15'));
  assert.ok(courses.every((pack) => pack.entriesPath.includes('src/shared/hainan.ts#')));
});
