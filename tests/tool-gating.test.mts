import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldOfferTools } from '../server/chat-stream.ts';

test('工具定义每轮都发给模型，由模型决定是否加行动卡', () => {
  // 闲聊也带 tools；模型可以选择不调用。
  assert.equal(shouldOfferTools('好无聊，做点什么好呢', []), true);
  assert.equal(shouldOfferTools('在吗', []), true);
  assert.equal(shouldOfferTools('讲个笑话', []), true);
  assert.equal(shouldOfferTools('我今天好累', []), true);

  // 明确要做事的词、短肯定句、确认卡后的“好”，当然也带。
  assert.equal(shouldOfferTools('提醒我 12 点收尾', []), true);
  assert.equal(
    shouldOfferTools('行，就这样吧', [
      { role: 'assistant', content: '那我建三条，确认卡会弹出来。' },
    ]),
    true,
  );
});
