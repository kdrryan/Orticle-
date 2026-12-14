import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  emailVerifiedAt: string | null;
  role: 'user' | 'moderator';
  balanceOrtic: number;
  createdAt: string;
}

export interface GuestSessionState {
  id: string;
  nickname: string;
  balanceOrtic: number;
  expiresAt: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  guestSession: GuestSessionState | null;
  unverifiedEmailWarning: boolean;
  loading: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  logoutGuest: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [guestSession, setGuestSession] = useState<GuestSessionState | null>(null);
  const [unverifiedEmailWarning, setUnverifiedEmailWarning] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: AuthUser | null;
        guestSession: GuestSessionState | null;
        unverifiedEmailWarning: boolean;
      }>('/api/auth/me');
      setUser(data.user);
      setGuestSession(data.guestSession);
      setUnverifiedEmailWarning(data.unverifiedEmailWarning);
    } catch {
      setUser(null);
      setGuestSession(null);
      setUnverifiedEmailWarning(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setUnverifiedEmailWarning(false);
    await refreshAuth();
  }, [refreshAuth]);

  const logoutGuest = useCallback(async () => {
    await apiFetch('/api/auth/guest/logout', { method: 'POST' });
    setGuestSession(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        guestSession,
        unverifiedEmailWarning,
        loading,
        refreshAuth,
        logout,
        logoutGuest,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
