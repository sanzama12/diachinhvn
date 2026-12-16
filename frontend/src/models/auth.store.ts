"use client";

import { create } from "zustand";

import { diachinhApi, setStoredToken } from "@/controllers/api.controller";
import type { FeatureFlagKey, UserProfile } from "@/models/domain.model";

interface AuthState {
  user: UserProfile | null;
  isHydrating: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  logout: () => void;
  hasPermission: (flag: FeatureFlagKey) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isHydrating: true,
  error: null,

  hydrate: async () => {
    set({ isHydrating: true, error: null });
    try {
      const me = await diachinhApi.me();
      set({ user: me, isHydrating: false });
    } catch {
      set({ user: null, isHydrating: false });
    }
  },

  setUser: (user) => set({ user, isHydrating: false, error: null }),

  logout: () => {
    setStoredToken(null);
    set({ user: null, isHydrating: false, error: null });
  },

  hasPermission: (flag) => {
    const u = get().user;
    if (!u || u.status !== "APPROVED") return false;
    if (u.role === "ADMIN") return true;
    return Boolean(u.feature_flags[flag]);
  },
}));
