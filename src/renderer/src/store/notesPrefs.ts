import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NotesFilter = 'all' | 'visible' | 'hidden';

interface NotesPrefs {
  filter: NotesFilter;
  setFilter: (filter: NotesFilter) => void;
}

/** 随记页的筛选偏好；只存 UI 状态，随记本身仍在服务端。 */
export const useNotesPrefs = create<NotesPrefs>()(
  persist(
    (set) => ({
      filter: 'all',
      setFilter: (filter) => set({ filter }),
    }),
    { name: 'persona.notesPrefs' },
  ),
);
