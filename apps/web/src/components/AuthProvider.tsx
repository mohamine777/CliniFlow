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
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const version = useRef(0);
  const sync = useRef<BroadcastChannel | null>(null);
  const setSession = useCallback((value: SessionInfo | null) => {
    version.current++;
    storeSession(value);
    setLoading(false);
    setOffline(false);
    sync.current?.postMessage('refresh');
  }, []);

  const refresh = useCallback(async () => {
    const ticket = ++version.current;
    try {
      const data = await apiFetch<SessionInfo>('/sessions/current', { signal: AbortSignal.timeout(8000) });
      if (version.current !== ticket) return;
      storeSession(data);
      setOffline(false);
    } catch (err) {
      if (version.current !== ticket) return;
      if (err instanceof ApiClientError && err.status === 401) {
        storeSession(null);
        setOffline(false);
      } else {
        setOffline(true);
      }
    } finally {
      if (version.current === ticket) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) void refresh(); };
    window.addEventListener('pageshow', onShow);
    if (typeof BroadcastChannel !== 'undefined') {
      sync.current = new BroadcastChannel('cliniflow-session');
      sync.current.onmessage = () => void refresh();
    }
    return () => {
      window.removeEventListener('pageshow', onShow);
      sync.current?.close();
      sync.current = null;
    };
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
      setSession(null);
    } catch {
      await refresh();
    }
  }, [session, refresh, setSession]);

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
