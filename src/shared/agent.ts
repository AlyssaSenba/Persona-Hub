export type McpConnection = {
  id: string;
  enabled: boolean;
  protocol?: 'legacy' | 'modern' | 'auto';
} & (
  | { transport: 'stdio'; command: string; args?: string[]; cwd?: string }
  | { transport: 'http'; url: string; oauth?: boolean; clientId?: string; scope?: string }
);
export interface AgentSettings {
  mode: 'trust' | 'ask' | 'disabled';
  connections: McpConnection[];
}
export type RunStatus =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'paused'
  | 'unknown'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';
export interface AgentRun {
  id: string;
  sessionId: string;
  requestId: string;
  status: RunStatus;
  text: string;
  message: string;
  createdAt: string;
  updatedAt: string;
}
export interface AgentEvent {
  seq: number;
  type: 'start' | 'chunk' | 'tool_start' | 'tool_end' | 'progress' | 'waiting' | 'done' | 'error';
  text: string;
  tool?: string;
}
