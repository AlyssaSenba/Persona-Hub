/** 房间 id → 中文标签；聊天/抽屉/记忆卡共用同一份，避免各写一套。 */
export const ROOM_LABELS: Record<string, string> = {
  chat: '对话',
  focus: '专注',
  language: '外语',
  writing: '写作',
  schedule: '日程',
  notes: '随记',
};

export function roomLabel(room: string | undefined): string {
  if (!room) return '';
  return ROOM_LABELS[room] ?? room;
}
