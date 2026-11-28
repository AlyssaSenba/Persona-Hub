import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldForceToolCall, shouldOfferTools } from '../server/chat-stream.ts';

const question = [{ role: 'assistant', content: '要我现在就把这条定下来吗？' }];

test('闲聊不挂工具，动作词和“行/好”才挂', () => {
  // 闲聊/提问/情绪：不挂工具，模型没法把它误判成建任务。
  assert.equal(shouldOfferTools('好无聊，做点什么好呢', []), false);
  assert.equal(shouldOfferTools('在吗', []), false);
  assert.equal(shouldOfferTools('讲个笑话', []), false);
  assert.equal(shouldOfferTools('我今天好累', []), false);

  // 明确要做事的词：挂。
  assert.equal(shouldOfferTools('提醒我 12 点收尾', []), true);
  assert.equal(shouldOfferTools('帮我记一下明天交作业', []), true);
  assert.equal(shouldOfferTools('把那个任务删掉', []), true);
  assert.equal(shouldOfferTools('安排一下周六的日程', []), true);

  // 上一句在问、用户短答“行”：挂；上一句不是问句时不挂。
  assert.equal(shouldOfferTools('行', question), true);
  assert.equal(shouldOfferTools('好', question), true);
  assert.equal(
    shouldOfferTools('行', [{ role: 'assistant', content: '今天风挺大。' }]),
    false,
  );
  assert.equal(shouldOfferTools('行', [{ role: 'assistant', content: '好的。' }]), false);
});

test('上一轮在提议建/记时，短肯定句也要挂工具', () => {
  const proposal = [
    {
      role: 'assistant',
      content: '那我建三条：英语主线、日语小任务、作息那条。确认卡会弹出来，你点一下才生效。',
    },
  ];
  assert.equal(shouldOfferTools('好', proposal), true);
  assert.equal(shouldOfferTools('行，就这样吧', proposal), true);
  assert.equal(shouldOfferTools('好，加吧', proposal), true);
  assert.equal(shouldOfferTools('可以', proposal), true);
  assert.equal(shouldOfferTools('不行，先别建', proposal), false);
  // 上一轮只是闲聊，仍然不挂。
  assert.equal(
    shouldOfferTools('好，就这样吧', [{ role: 'assistant', content: '今天风挺大。' }]),
    false,
  );
  assert.equal(shouldOfferTools('好累', proposal), false);
  assert.equal(shouldOfferTools('好无聊', proposal), false);
  const goalTalk = [
    { role: 'assistant', content: '英语当主线，日语放成小任务。要我建两个目标吗？' },
    { role: 'user', content: '好，加吧' },
    { role: 'assistant', content: '为什么都是三个月？' },
  ];
  assert.equal(shouldOfferTools('行，就这样吧', goalTalk), true);
});

test('上一轮明确提议、用户只回好时，强制模型调工具', () => {
  const proposal = [{ role: 'assistant', content: '那我建三条，确认卡会弹出来。' }];
  const retry = [{ role: 'assistant', content: '好，我再提一次。这次就一条，先试英语主线，看卡出不出来。' }];
  assert.equal(shouldForceToolCall('好', proposal), true);
  assert.equal(shouldForceToolCall('好', retry), true);
  assert.equal(shouldForceToolCall('好，加吧', proposal), true);
  assert.equal(shouldForceToolCall('好', [{ role: 'assistant', content: '今天风挺大。' }]), false);
  assert.equal(shouldForceToolCall('好累', proposal), false);
  assert.equal(shouldForceToolCall('不行，先别建', proposal), false);
});
