import { create } from 'zustand';

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  orgId: string;
  avatarUrl: string | null;
}

interface Organization {
  id: string;
  name: string;
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  organization: Organization | null;
  login: (user: User, organization: Organization | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated: false,
  user: null,
  organization: null,

  login: (user, organization) =>
    set({ isAuthenticated: true, user, organization }),

  logout: () =>
    set({ isAuthenticated: false, user: null, organization: null }),
}));
