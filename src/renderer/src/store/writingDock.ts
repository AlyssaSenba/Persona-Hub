import { useSyncExternalStore } from 'react';

export interface WritingDockContext {
  projectId: string;
  sceneId: string | null;
  updatedAt?: string;
  selection?: { start: number; end: number };
}

let current: WritingDockContext = { projectId: '', sceneId: null };
const listeners = new Set<() => void>();

export function setWritingDockContext(
  projectId: string,
  sceneId: string | null,
  updatedAt?: string,
): void {
  const same = current.projectId === projectId && current.sceneId === sceneId;
  if (same && current.updatedAt === updatedAt) return;
  current = { projectId, sceneId, updatedAt, selection: same ? current.selection : undefined };
  for (const listener of listeners) listener();
}

export function setWritingSelection(sceneId: string, start: number, end: number) {
  if (sceneId !== current.sceneId || (start === end && !current.selection)) return;
  current = { ...current, selection: start < end ? { start, end } : undefined };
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
