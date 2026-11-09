import { z } from 'zod';
import { HttpError } from './errors.ts';

/**
 * 请求体统一在这里过 schema：不合法直接 400，不再靠 `as SomeInput` 假类型。
 * 返回类型由调用方标注（schema 允许 extra 字段透传时，T 比 parse 输出更宽）。
 */
export function parseBody<T>(schema: z.ZodTypeAny, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path?.length ? issue.path.join('.') : 'body';
    const message = issue?.message ?? '参数不合法';
    throw new HttpError(400, `参数不合法：${where} ${message}`.trim());
  }
  return parsed.data as T;
}
