import { useSyncExternalStore } from 'react';

export interface WritingDockContext {
  projectId: string;
  sceneId: string | null;
}

let current: WritingDockContext = { projectId: '', sceneId: null };
const listeners = new Set<() => void>();

export function setWritingDockContext(projectId: string, sceneId: string | null): void {
  if (current.projectId === projectId && current.sceneId === sceneId) return;
  current = { projectId, sceneId };
  for (const listener of listeners) listener();
}

export function clearWritingDockContext(): void {
  if (!current.projectId && !current.sceneId) return;
  current = { projectId: '', sceneId: null };
  for (const listener of listeners) listener();
}

export function useWritingDockContext(): WritingDockContext {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => current,
  );
}
