import { z } from 'zod';

/** 一条聊天历史只校验真正用到的字段，其余（id/createdAt/kind）原样透传。 */
export const ChatMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant', 'system']),
    content: z.string().max(20000),
  })
  .passthrough();

export const ChatSendSchema = z.object({
  requestId: z.string().min(1).max(120),
  // 与 README 的“单条最多 8000 字”保持一致；超长直接 400，不送给模型。
  text: z.string().min(1).max(8000),
  history: z.array(ChatMessageSchema).max(100).default([]),
});

/** 设置是扁平对象；这里只拒绝数组/原始值/null，具体字段仍由 saveSettings 归一化。 */
export const SettingsSaveSchema = z.record(z.string(), z.unknown());

export const ActionConfirmSchema = z.object({
  id: z.string().min(1).max(120),
});

export const ActionCancelSchema = z.object({
  id: z.string().min(1).max(120),
});

export const LanguageReviewSchema = z.object({
  cardId: z.string().min(1).max(120),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

export const ChatHistorySaveSchema = z.object({
  messages: z.array(ChatMessageSchema).max(500),
});
