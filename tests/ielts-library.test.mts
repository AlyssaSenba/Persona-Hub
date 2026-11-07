import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { IeltsLibrary } from '../server/ielts-library.ts';
import { gradeIeltsAnswers, hasIeltsAnswerKey } from '../server/ielts-answers.ts';
import {
  gradeIeltsReading,
  hasIeltsReadingAnswerKey,
} from '../server/ielts-reading-answers.ts';

function touch(file: string, content = 'x'): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

test('本地真题库：按剑 N/Test N/Section N 推断，缺册不伪造，路径可回读', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-ielts-library-'));
  const configDir = path.join(root, 'config');
  fs.mkdirSync(configDir, { recursive: true });

  touch(path.join(root, '剑15', 'IELTS15_test1_audio1.mp3'));
  touch(path.join(root, '剑15', 'IELTS15_test1_audio2.mp3'));
  touch(path.join(root, '剑16', 'Test 1 Part 1.mp3'));
  touch(path.join(root, '剑17 完整版', '听力音频', 'C17-T1-P1.mp3'));
  touch(path.join(root, '剑桥雅思18', '剑18音频', '18-2-4.mp3'));
  touch(path.join(root, 'a19', '19音频', 'Test3 Part1.mp3'));
  touch(path.join(root, '剑20', '剑20 听力音频 T1S1-S4', 'T1S1.mp3'));
  touch(path.join(root, '[真题]', '【15】剑桥雅思真题15.pdf'));
  touch(path.join(root, '[真题]', '【16】剑桥雅思真题16.pdf'));
  touch(path.join(root, '[真题]', '剑桥雅思17（A类）.pdf'));
  touch(path.join(root, '[真题]', '剑桥雅思18.pdf'));
  touch(path.join(root, '[真题]', '剑桥雅思真题19.pdf'));
  touch(path.join(root, '剑20', '剑20-Test1.pdf'));

  try {
    const library = new IeltsLibrary(configDir);
    const snapshot = library.setRoot(root);
    assert.equal(snapshot.root, root);
    assert.deepEqual(
      snapshot.books.map((book) => book.book),
      [15, 16, 17, 18, 19, 20],
    );
    assert.deepEqual(snapshot.missingBooks, [21, 22]);
    assert.equal(snapshot.books[0].tests[0].pdfName, '【15】剑桥雅思真题15.pdf');
    assert.equal(snapshot.books[0].tests[0].sections.length, 2);
    assert.equal(snapshot.books[0].tests[0].readingPages.length, 12);
    assert.deepEqual(snapshot.books[0].tests[0].writingPages, [30, 31]);
    assert.match(snapshot.books[0].tests[0].writingPromptTask2, /owning a home/);
    assert.equal(snapshot.books[0].tests[0].writingTitleTask2, '买房还是租房');
    assert.deepEqual(snapshot.books[0].tests[0].readingAnswerPages, [122]);
    assert.equal(snapshot.books[1].tests[0].sections[0].fileName, 'Test 1 Part 1.mp3');
    assert.equal(snapshot.books[2].tests[0].sections[0].fileName, 'C17-T1-P1.mp3');
    assert.equal(snapshot.books[3].tests[0].test, 2);
    assert.equal(snapshot.books[3].tests[0].sections[0].fileName, '18-2-4.mp3');
    assert.equal(snapshot.books[4].tests[0].test, 3);
    assert.equal(snapshot.books[4].tests[0].sections[0].fileName, 'Test3 Part1.mp3');
    assert.equal(snapshot.books[5].tests[0].pdfName, '剑20-Test1.pdf');

    const section = snapshot.books[0].tests[0].sections[0];
    assert.ok(library.audioFile(section.id));
    assert.ok(library.pdfFile(snapshot.books[0].tests[0].pdfId));
    assert.equal(library.audioFile('../../Windows/win.ini'), null);
    assert.throws(() => library.setRoot(path.join(root, 'missing')), /不存在/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('雅思判分：填空题区分大小写、选择题不区分、29&30 多选可换序', () => {
  for (const book of [15, 16, 17, 18, 19, 20]) {
    for (const test of [1, 2, 3, 4]) {
      assert.equal(hasIeltsAnswerKey(book, test), true, `${book}-${test} 缺答案键`);
      assert.equal(gradeIeltsAnswers(book, test, {}).items.length, 40);
    }
  }
  assert.equal(hasIeltsAnswerKey(20, 4), true);
  const answers: Record<string, string> = {
    1: 'jamieson',
    2: 'afternoon',
    3: 'communication',
    4: 'week',
    5: 'ten',
    6: 'suit',
    7: 'passport',
    8: 'personality',
    9: 'feedback',
    10: 'time',
    11: 'a',
    12: 'b',
    13: 'a',
    14: 'c',
    15: 'river',
    16: '1422',
    17: 'top',
    18: 'pass',
    19: 'steam',
    20: 'capital',
    21: 'g',
    22: 'f',
    23: 'a',
    24: 'e',
    25: 'b',
    26: 'c',
    27: 'c',
    28: 'a',
    29: 'd',
    30: 'b',
    31: 'shelter',
    32: 'oil',
    33: 'roads',
    34: 'insects',
    35: 'grass',
    36: 'water',
    37: 'soil',
    38: 'dry',
    39: 'simple',
    40: 'nest',
  };
  const full = gradeIeltsAnswers(15, 1, answers);
  assert.equal(full.score, 40);
  assert.equal(full.band, '9.0');
  assert.deepEqual(full.sectionScores, [10, 10, 10, 10]);

  const caseMismatch = gradeIeltsAnswers(15, 1, { ...answers, 1: 'Jamieson', 5: 'Ten' });
  assert.equal(caseMismatch.score, 38);
  assert.equal(caseMismatch.items[0].correct, false);
  assert.equal(caseMismatch.items[4].correct, false);

  const choiceCase = gradeIeltsAnswers(15, 1, { ...answers, 11: 'A' });
  assert.equal(choiceCase.score, 40);

  const swapped = gradeIeltsAnswers(15, 1, { ...answers, 29: 'B', 30: 'D' });
  assert.equal(swapped.score, 40);

  const duplicated = gradeIeltsAnswers(15, 1, { ...answers, 29: 'B', 30: 'B' });
  assert.equal(duplicated.score, 38);
  assert.equal(duplicated.items[28].correct, false);
  assert.equal(duplicated.items[29].correct, false);
});

test('雅思阅读判分：大小写不敏感、T/F/NG 缩写、23&24 可换序', () => {
  for (const book of [15, 16, 17, 18, 19, 20]) {
    for (const test of [1, 2, 3, 4]) {
      assert.equal(hasIeltsReadingAnswerKey(book, test), true, `${book}-${test} 缺阅读答案键`);
      assert.equal(gradeIeltsReading(book, test, {}).items.length, 40);
    }
  }

  const answers: Record<string, string> = {
    1: 'oval',
    2: 'husk',
    3: 'seed',
    4: 'mace',
    5: 'false',
    6: 'not given',
    7: 'true',
    8: 'arabs',
    9: 'plague',
    10: 'lime',
    11: 'run',
    12: 'mauritius',
    13: 'tsunami',
    14: 'c',
    15: 'b',
    16: 'e',
    17: 'g',
    18: 'd',
    19: 'human error',
    20: 'car sharing',
    21: 'ownership',
    22: 'mileage',
    23: 'c',
    24: 'd',
    25: 'a',
    26: 'e',
    27: 'a',
    28: 'c',
    29: 'c',
    30: 'd',
    31: 'a',
    32: 'b',
    33: 'e',
    34: 'a',
    35: 'd',
    36: 'e',
    37: 'b',
    38: 'unique expeditions',
    39: 'uncontacted',
    40: 'land surface',
  };
  const full = gradeIeltsReading(15, 1, answers);
  assert.equal(full.score, 40);
  assert.equal(full.band, '9.0');
  assert.deepEqual(full.sectionScores, [13, 13, 14]);

  const insensitive = gradeIeltsReading(15, 1, {
    ...answers,
    1: 'OVAL',
    6: 'NG',
    7: 'T',
    20: 'car-sharing',
  });
  assert.equal(insensitive.score, 40);

  const swapped = gradeIeltsReading(15, 1, { ...answers, 23: 'D', 24: 'C' });
  assert.equal(swapped.score, 40);

  const duplicated = gradeIeltsReading(15, 1, { ...answers, 23: 'C', 24: 'C' });
  assert.equal(duplicated.score, 38);
  assert.equal(duplicated.items[22].correct, false);
  assert.equal(duplicated.items[23].correct, false);
});
