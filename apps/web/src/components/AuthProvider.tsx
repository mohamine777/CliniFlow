'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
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
  const [session, storeSession] = useState<SessionInfo | null>(null);
  const epoch = useRef(0);
  const setSession = useCallback((next: SessionInfo | null) => {
    epoch.current++;
    storeSession(next);
    setLoading(false);
    if (next) setOffline(false);
  }, []);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    const attempt = ++epoch.current;
    try {
      const data = await apiFetch<SessionInfo>('/sessions/current', {
        signal: AbortSignal.timeout(8000),
      });
      if (attempt !== epoch.current) return;
      storeSession(data);
      setOffline(false);
    } catch (err) {
      if (attempt !== epoch.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        storeSession(null);
        setOffline(false);
      } else {
        setOffline(true);
      }
    } finally {
      if (attempt === epoch.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onOffline = () => {
      epoch.current++;
      setLoading(false);
      setOffline(true);
    };
    const onOnline = () => {
      void refresh();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [refresh]);

  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(() => {
      if (navigator.onLine) void refresh();
    }, 10000);
    return () => clearInterval(timer);
  }, [offline, refresh]);

  const logout = useCallback(async () => {
    if (!session) return;
    try {
      await apiFetch('/sessions/current', {
        method: 'DELETE',
        csrfToken: session.csrfToken,
      });
      setSession(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) setSession(null);
      else setOffline(true);
    }
  }, [session, setSession]);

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
