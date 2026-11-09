/** 统一截断输入文本：去首尾空白并限制长度。 */
export function clampText(value: unknown, maxLength: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLength);
}
