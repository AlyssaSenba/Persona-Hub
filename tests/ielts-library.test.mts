import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { IeltsLibrary } from '../server/ielts-library.ts';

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
