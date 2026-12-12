import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Language } from '@/constants/brand';

interface UIState {
  language: Language;
  setLanguage: (l: Language) => void;
}

export const useUIStore = create<UIState>()(
  persist((set) => ({ language: 'en', setLanguage: (language) => set({ language }) }), { name: 'ai-erp-ui' }),
);
