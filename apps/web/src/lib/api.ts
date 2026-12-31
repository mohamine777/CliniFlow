'use client';

import type { Locale } from '@cliniflow/contracts';

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '/api/v1';

export interface SessionInfo {
  user: {
    id: string;
    identifier: string;
    displayName: string;
    preferredLocale: Locale;
  };
  isOperator: boolean;
  memberships: Array<{
    membershipId: string;
    clinicId: string;
    clinicName: string;
    clinicSlug: string;
    roles: string[];
  }>;
  csrfToken: string;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly alternatives?: Array<{
    slotId: string;
    startsAt: string;
    endsAt: string;
    feeCentimes: number;
  }>;

  constructor(
    status: number,
    code: string,
    requestId: string,
    alternatives?: Array<{
      slotId: string;
      startsAt: string;
      endsAt: string;
      feeCentimes: number;
    }>,
  ) {
    super(code);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.alternatives = alternatives;
  }
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit & { csrfToken?: string; idempotencyKey?: string },
): Promise<T> {
  // Offline actions must never be silently queued or replayed.
  if (typeof navigator !== 'undefined' && !navigator.onLine && !['GET','HEAD'].includes((options?.method??'GET').toUpperCase())) {
    throw new TypeError('Offline');
  }
  const headers = new Headers(options?.headers);
  if (options?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options?.csrfToken) {
    headers.set('X-CSRF-Token', options.csrfToken);
  }
  if (options?.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  if (!res.ok) {
    let code = 'INTERNAL_ERROR';
    let requestId = res.headers.get('x-request-id') ?? 'unknown';
    let alternatives: ApiClientError['alternatives'];
    try {
      const data = (await res.json()) as {
        code?: string;
        requestId?: string;
        alternatives?: ApiClientError['alternatives'];
      };
      if (data.code) code = data.code;
      if (data.requestId) requestId = data.requestId;
      if (data.alternatives) alternatives = data.alternatives;
    } catch {
      // keep defaults
    }
    throw new ApiClientError(res.status, code, requestId, alternatives);
  }

  return (await res.json()) as T;
}

export function formatLocalTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

export function formatLocalDate(iso: string, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-DZ' : locale === 'fr' ? 'fr-DZ' : 'en-GB',
    {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone,
    },
  ).format(new Date(iso));
}

export function getLocalHour(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
  return Number.parseInt(parts, 10);
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cf-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
