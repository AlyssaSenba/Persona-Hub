import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldOfferTools } from '../server/chat-stream.ts';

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
