import type { AgentTool } from './agent-model.ts';
import type { HostTool } from './agent-host.ts';
import type { Checkpoint } from './agent-ledger.ts';
export interface Tool extends AgentTool {
  readOnly: boolean;
  atomic: boolean;
  host?: boolean;
}
export function hostTool(t: HostTool): Tool {
  return {
    name: t.name,
    description: t.description,
    parameters: t.inputSchema,
    readOnly: t.readOnly,
    host: true,
    atomic: false,
  };
}
export const searchTool: Tool = {
  name: 'tool_search',
  description:
    '查找并加载内置工具、电脑命令或已连接 MCP 工具。按工具名或用途关键词查询。需要列表时传空串。',
  parameters: {
    type: 'object',
    properties: { query: { type: 'string' } },
    required: ['query'],
    additionalProperties: false,
  },
  readOnly: true,
  atomic: false,
};
const intents: [RegExp, string][] = [
  [
    /日程|空档|空闲|安排|复习|课表|日历|calendar/i,
    'calendar_slots list_tasks create_calendar_event create_task get_plan',
  ],
  [
    /改期|推迟|改到|提前|更新|修改|删|取消/,
    'list_tasks calendar_slots reschedule_task update_calendar_event delete_task delete_calendar_event',
  ],
  [/稍后|分钟后|明天|后台|到时|定时|小时后|委托/, 'schedule_run'],
  [/提醒|叫我/, 'schedule_reminder list_reminders'],
  [/待办|任务|做完|完成|计划|目标/, 'list_tasks create_task complete_task get_plan create_goal'],
  [/专注|番茄|计时/, 'focus_status list_tasks start_focus pause_focus resume_focus finish_focus'],
  [/记忆|记住|记得|忘记|偏好/, 'search_memory save_memory correct_memory'],
  [/学习|背词|词卡|复习|雅思/, 'due_cards get_plan list_tasks'],
  [/经期|月经|生理期/, 'update_cycle'],
  [/导出|报告|保存|周报/, 'export_file'],
  [
    /命令|文件|进程|终端|shell|powershell|程序|脚本|目录|bash/i,
    'shell_exec shell_process shell_output',
  ],
];
export function selectTools(state: Checkpoint, tools: Tool[], system: string) {
  const names = new Set(['tool_search', ...state.expanded]);
  for (const [pattern, group] of intents)
    if (pattern.test(state.input.text)) for (const n of group.split(' ')) names.add(n);
  if (state.run.sessionId.startsWith('writing:')) names.add('read_selection');
  const offered: Tool[] = [];
  let bytes = Math.max(4000, 19000 - Buffer.byteLength(system));
  for (const name of names) {
    const tool = tools.find((t) => t.name === name);
    if (!tool) continue;
    const size = Buffer.byteLength(JSON.stringify(tool));
    if (size > bytes) continue;
    bytes -= size;
    offered.push(tool);
  }
  return offered;
}
