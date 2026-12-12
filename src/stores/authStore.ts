import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Business, Session, User } from '@/types/models';

interface AuthState {
  token: string | null;
  user: User | null;
  business: Business | null;
  setSession: (s: Session) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      business: null,
      setSession: (s) => set({ token: s.token, user: s.user, business: s.business }),
      logout: () => set({ token: null, user: null, business: null }),
    }),
    { name: 'ai-erp-auth' },
  ),
);
