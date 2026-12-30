'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiFetch, ApiClientError, type SessionInfo } from '@/lib/api';

interface AuthContextValue {
  session: SessionInfo | null;
  loading: boolean;
  offline: boolean;
  refresh: () => Promise<void>;
  setSession: (s: SessionInfo | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  offline: false,
  refresh: async () => undefined,
  setSession: () => undefined,
  logout: async () => undefined,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<SessionInfo>('/sessions/current');
      setSession(data);
      setOffline(false);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setSession(null);
        setOffline(false);
      } else {
        setOffline(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => {
      setOffline(false);
      void refresh();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [refresh]);

  const logout = useCallback(async () => {
    if (!session) return;
    try {
      await apiFetch('/sessions/current', {
        method: 'DELETE',
        csrfToken: session.csrfToken,
      });
    } finally {
      setSession(null);
    }
  }, [session]);

  return (
    <AuthContext.Provider
      value={{ session, loading, offline, refresh, setSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
