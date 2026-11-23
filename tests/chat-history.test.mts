import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ChatHistoryStore, normalizeChatRetention } from '../server/chat-history.ts';
import { nextChatTimes } from '../src/shared/chat-order.ts';
import type { ChatMessage } from '../src/shared/types.ts';

function makeMessages(count: number, start = Date.parse('2026-01-01T00:00:00.000Z')): ChatMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `m-${String(index).padStart(3, '0')}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `消息 ${index}`,
    createdAt: new Date(start + index * 1000).toISOString(),
  }));
}

interface Fixture {
  dir: string;
  store: ChatHistoryStore;
  close: () => void;
}

function fixture(retention = 100): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-chat-'));
  const store = new ChatHistoryStore(dir, () => retention);
  return {
    dir,
    store,
    close: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function backupFiles(dir: string): string[] {
  const backups = path.join(dir, 'backups');
  return fs.existsSync(backups)
    ? fs.readdirSync(backups).filter((name) => name.startsWith('chat-before-archive-'))
    : [];
}

function archiveLines(dir: string): string[] {
  const archive = path.join(dir, 'chat-archive');
  if (!fs.existsSync(archive)) return [];
  return fs
    .readdirSync(archive)
    .filter((name) => name.endsWith('.jsonl'))
    .flatMap((name) =>
      fs
        .readFileSync(path.join(archive, name), 'utf8')
        .split('\n')
        .filter(Boolean),
    );
}

test('聊天归档：超上限的消息进 JSONL，第一次归档前备份，重复保存不重复归档', () => {
  const f = fixture(100);
  try {
    const all = makeMessages(120);
    // 先放一份旧 chat.json，验证第一次归档前的备份。
    fs.writeFileSync(
      path.join(f.dir, 'chat.json'),
      JSON.stringify({ messages: all.slice(0, 50) }),
      'utf8',
    );

    const kept = f.store.save(all);
    assert.equal(kept.length, 100);
    assert.equal(kept[0]?.id, 'm-020');
    assert.equal(kept[99]?.id, 'm-119');

    assert.equal(archiveLines(f.dir).length, 20);
    assert.equal(backupFiles(f.dir).length, 1);
    const backup = JSON.parse(
      fs.readFileSync(
        path.join(f.dir, 'backups', backupFiles(f.dir)[0] as string),
        'utf8',
      ),
    ) as { messages: ChatMessage[] };
    assert.equal(backup.messages.length, 50);

    // 客户端再提交同一份完整列表：窗口不变，归档不重复。
    const again = f.store.save(all);
    assert.equal(again.length, 100);
    assert.equal(archiveLines(f.dir).length, 20);
    assert.equal(backupFiles(f.dir).length, 1);
  } finally {
    f.close();
  }
});

test('聊天归档：before/limit 分页从近到远，hasMore 正确', () => {
  const f = fixture(100);
  try {
    f.store.save(makeMessages(250));
    const window = f.store.load();
    assert.equal(window.length, 100);
    assert.equal(window[0]?.id, 'm-150');

    const first = f.store.pageBefore(
      window[0]?.createdAt as string,
      window[0]?.id as string,
      50,
    );
    assert.equal(first.messages.length, 50);
    assert.equal(first.messages[0]?.id, 'm-100');
    assert.equal(first.messages[49]?.id, 'm-149');
    assert.equal(first.hasMore, true);

    const second = f.store.pageBefore(
      first.messages[0]?.createdAt as string,
      first.messages[0]?.id as string,
      50,
    );
    assert.equal(second.messages[0]?.id, 'm-050');
    assert.equal(second.messages[49]?.id, 'm-099');
    assert.equal(second.hasMore, true);

    const last = f.store.pageBefore(
      second.messages[0]?.createdAt as string,
      second.messages[0]?.id as string,
      50,
    );
    assert.equal(last.messages.length, 50);
    assert.equal(last.messages[0]?.id, 'm-000');
    assert.equal(last.hasMore, false);
    assert.equal(f.store.hasEarlier(window[0]), true);
  } finally {
    f.close();
  }
});

test('聊天归档：清空只清当前窗口，归档保留但被 clearedAt 挡住', () => {
  const f = fixture(100);
  try {
    f.store.save(makeMessages(150));
    assert.equal(f.store.load().length, 100);
    assert.equal(archiveLines(f.dir).length, 50);

    f.store.clear();
    assert.deepEqual(f.store.load(), []);
    assert.equal(archiveLines(f.dir).length, 50);
    const archive = path.join(f.dir, 'chat-archive');
    assert.equal(fs.existsSync(path.join(archive, 'meta.json')), true);

    const old = makeMessages(150)[0] as ChatMessage;
    assert.equal(f.store.hasEarlier(old), false);
    assert.equal(f.store.pageBefore(old.createdAt, old.id, 50).messages.length, 0);
    assert.deepEqual(f.store.archivedMessages(), []);

    // 清空后的新消息仍正常保留，但不会被旧归档重新翻出来。
    const fresh: ChatMessage = {
      id: 'm-new',
      role: 'user',
      content: '清空后的新消息',
      createdAt: new Date().toISOString(),
    };
    f.store.save([fresh]);
    assert.deepEqual(
      f.store.load().map((message) => message.id),
      ['m-new'],
    );
    assert.equal(f.store.hasEarlier(fresh), false);
  } finally {
    f.close();
  }
});

test('聊天归档：过滤错误/主动/空内容，时间统一成 ISO，保留值只接受 100/200/500', () => {
  const f = fixture(100);
  try {
    const saved = f.store.save([
      { id: 'm-1', role: 'user', content: '正常', createdAt: '2026-01-01T08:00:00+08:00' },
      { id: 'm-2', role: 'assistant', content: '[错误] boom', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'm-3', role: 'assistant', content: '主动', createdAt: '2026-01-01T00:00:01Z', proactive: true },
      { id: 'm-4', role: 'user', content: '   ', createdAt: '2026-01-01T00:00:02Z' },
      { id: 'm-5', role: 'user', content: '坏时间', createdAt: 'not-a-date' },
      { role: 'user', content: '没 id', createdAt: '2026-01-01T00:00:03Z' },
    ]);
    assert.equal(saved.length, 1);
    assert.equal(saved[0]?.id, 'm-1');
    assert.equal(saved[0]?.createdAt, '2026-01-01T00:00:00.000Z');

    assert.equal(normalizeChatRetention(100), 100);
    assert.equal(normalizeChatRetention(200), 200);
    assert.equal(normalizeChatRetention(500), 500);
    assert.equal(normalizeChatRetention(300), 200);
    assert.equal(normalizeChatRetention('100'), 100);
    assert.equal(normalizeChatRetention('abc'), 200);
  } finally {
    f.close();
  }
});

test('聊天排序：同一毫秒的用户提问与回复，重启后仍用户在前', () => {
  const f = fixture(100);
  try {
    const at = '2026-11-23T12:50:23.987Z';
    const assistant: ChatMessage = { id: 'a-reply', role: 'assistant', content: '回复', createdAt: at };
    const user: ChatMessage = { id: 'z-question', role: 'user', content: '提问', createdAt: at };
    // 模拟旧文件：AI 回复在前、用户提问在后，两者同一毫秒。
    fs.writeFileSync(
      path.join(f.dir, 'chat.json'),
      JSON.stringify({ messages: [assistant, user] }),
      'utf8',
    );

    const loaded = f.store.load();
    assert.deepEqual(loaded.map((message) => message.role), ['user', 'assistant']);
    assert.equal(loaded[0]?.id, 'z-question');
    assert.equal(loaded[1]?.id, 'a-reply');
    assert.deepEqual(
      loaded.map((message) => message.createdAt),
      ['2026-11-23T12:50:23.987Z', '2026-11-23T12:50:23.988Z'],
    );

    // 客户端把旧顺序原样提交，也按用户在前保存；再次加载保持稳定。
    f.store.save([assistant, user]);
    const saved = f.store.load();
    assert.deepEqual(saved.map((message) => message.role), ['user', 'assistant']);
    assert.equal(saved[1]?.createdAt, '2026-11-23T12:50:23.988Z');
    assert.equal(f.store.load()[1]?.createdAt, '2026-11-23T12:50:23.988Z');

    // 新消息也必须是两个递增时间。
    const [userAt, assistantAt] = nextChatTimes([{ createdAt: at }]);
    assert.equal(Date.parse(assistantAt) - Date.parse(userAt), 1);
    assert.equal(Date.parse(userAt) > Date.parse(at), true);
  } finally {
    f.close();
  }
});

test('新的一段：rotate 把当前窗口归档后清空，旧消息仍能用“加载更早”翻到', () => {
  const f = fixture(100);
  try {
    const all = makeMessages(6);
    f.store.save(all);
    assert.equal(f.store.load().length, 6);

    f.store.rotate();
    assert.deepEqual(f.store.load(), []);
    assert.equal(archiveLines(f.dir).length, 6);
    // 和“清空聊天”不同：这里不写 clearedAt，归档仍然可见。
    assert.equal(fs.existsSync(path.join(f.dir, 'chat-archive', 'meta.json')), false);
    assert.equal(f.store.archivedMessages().length, 6);
    const oldest = all[0] as ChatMessage;
    assert.equal(f.store.hasEarlier(oldest), false);
    const page = f.store.pageBefore(all[5]?.createdAt ?? '', all[5]?.id ?? '', 50);
    assert.equal(page.messages.length, 5);

    // 新消息照常写回；rotate 空窗口时不重复归档。
    const fresh: ChatMessage = { id: 'm-new', role: 'user', content: '新的一段', createdAt: new Date().toISOString() };
    f.store.save([fresh]);
    assert.deepEqual(
      f.store.load().map((message) => message.id),
      ['m-new'],
    );
    f.store.rotate();
    assert.equal(archiveLines(f.dir).length, 7);
  } finally {
    f.close();
  }
});
