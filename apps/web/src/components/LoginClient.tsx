'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { t, type Locale } from '@cliniflow/contracts';
import { apiFetch, ApiClientError, type SessionInfo } from '@/lib/api';
import { useAuth } from './AuthProvider';

export function LoginClient({ locale }: { locale: Locale }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next');
  const { setSession } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<SessionInfo>('/sessions', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setSession(data);
      const safeNext =
        nextUrl && nextUrl.startsWith('/') && !nextUrl.startsWith('//')
          ? nextUrl
          : `/${locale}`;
      router.push(safeNext);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setError(t(locale, 'loginFailed'));
      } else {
        setError(t(locale, 'errorNetwork'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto cf-card p-6 space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t(locale, 'loginTitle')}</h1>
        <p className="text-sm text-[var(--cf-muted)]">
          {t(locale, 'loginSubtitle')}
        </p>
      </div>

      <div className="p-3 rounded-xl bg-[var(--cf-action-soft)] text-[var(--cf-text)] text-xs font-medium">
        {t(locale, 'loginDemoNote')}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[var(--cf-danger-soft)] text-[var(--cf-danger)] text-sm font-semibold"
        >
          {error}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="login-identifier"
            className="block text-sm font-semibold mb-1"
          >
            {t(locale, 'loginIdentifier')}
          </label>
          <input
            id="login-identifier"
            type="text"
            autoComplete="username"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            className="cf-input"
            placeholder="patientOne"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-sm font-semibold mb-1"
          >
            {t(locale, 'loginPassword')}
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="cf-input"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="cf-btn-primary w-full"
        >
          {submitting ? t(locale, 'loginSubmitting') : t(locale, 'loginSubmit')}
        </button>
      </form>
    </div>
  );
}
