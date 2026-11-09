import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FocusKind } from '@shared/types';

interface FocusPrefs {
  kind: FocusKind;
  minutes: number;
  binding: string;
  setKind: (kind: FocusKind) => void;
  setMinutes: (minutes: number) => void;
  setBinding: (binding: string) => void;
}

/**
 * 专注页上次的选择（正计时/倒计时、分钟数、绑定任务）。
 * 只存 UI 偏好，不存会话状态；会话仍在服务端 focus_sessions 里。
 */
export const useFocusPrefs = create<FocusPrefs>()(
  persist(
    (set) => ({
      kind: 'countdown',
      minutes: 25,
      binding: '',
      setKind: (kind) => set({ kind }),
      setMinutes: (minutes) => set({ minutes }),
      setBinding: (binding) => set({ binding }),
    }),
    { name: 'persona.focusPrefs' },
  ),
);
