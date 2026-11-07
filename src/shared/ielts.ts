/**
 * 雅思真题写作的共享小工具。
 *
 * 草稿 key 由服务端和前端共同使用；集中在这里，避免两边各拼一次后
 * 出现“保存到 A、读取却找 B”的漂移（之前 UI 用 15-1-task2、服务端
 * 用 ielts-draft-15-1-2，就是这一类 bug）。
 */
export function ieltsDraftKey(book: number, test: number, task: 1 | 2): string {
  return `ielts-draft-${book}-${test}-${task}`;
}
