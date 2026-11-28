import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FocusKind } from '@shared/types';

export interface FocusPomodoroPrefs {
  /** 工作分钟数。 */
  work: number;
  /** 短休分钟数。 */
  shortBreak: number;
  /** 长休分钟数。 */
  longBreak: number;
  /** 每几轮工作后长休。 */
  rounds: number;
}

interface FocusPrefs {
  kind: FocusKind;
  minutes: number;
  binding: string;
  pomodoro: FocusPomodoroPrefs;
  setKind: (kind: FocusKind) => void;
  setMinutes: (minutes: number) => void;
  setBinding: (binding: string) => void;
  setPomodoro: (patch: Partial<FocusPomodoroPrefs>) => void;
}

export const DEFAULT_POMODORO: FocusPomodoroPrefs = {
  work: 25,
  shortBreak: 5,
  longBreak: 15,
  rounds: 4,
};

/**
 * 专注页上次的选择（正计时/倒计时/番茄钟、分钟数、绑定任务、番茄参数）。
 * 只存 UI 偏好，不存会话状态；会话仍在服务端 focus_sessions 里。
 */
export const useFocusPrefs = create<FocusPrefs>()(
  persist(
    (set) => ({
      kind: 'countdown',
      minutes: 25,
      binding: '',
      pomodoro: DEFAULT_POMODORO,
      setKind: (kind) => set({ kind }),
      setMinutes: (minutes) => set({ minutes }),
      setBinding: (binding) => set({ binding }),
      setPomodoro: (patch) =>
        set((state) => ({
          pomodoro: { ...DEFAULT_POMODORO, ...state.pomodoro, ...patch },
        })),
    }),
    { name: 'persona.focusPrefs' },
  ),
);
