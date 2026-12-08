'use client';

interface ParsedClientDsn {
  envelopeUrl: string;
  publicKey: string;
  dsn: string;
}

function parseClientDsn(raw: string | undefined): ParsedClientDsn | null {
  const dsn = raw?.trim();
  if (!dsn) return null;
  try {
    const parsed = new URL(dsn);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!publicKey || !projectId) return null;
    return {
      dsn,
      publicKey,
      envelopeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

export function isClientSentryEnabled(): boolean {
  return Boolean(parseClientDsn(process.env.NEXT_PUBLIC_SENTRY_DSN));
}

export function captureClientException(
  error: unknown,
  tags?: Record<string, string>,
): void {
  const parsed = parseClientDsn(process.env.NEXT_PUBLIC_SENTRY_DSN);
  if (!parsed || typeof window === 'undefined') return;

  const err =
    error instanceof Error ? error : new Error(String(error ?? 'Client error'));
  const eventId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.slice(
          0,
          32,
        );

  const envelope = [
    JSON.stringify({
      event_id: eventId,
      sent_at: new Date().toISOString(),
      dsn: parsed.dsn,
    }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify({
      event_id: eventId,
      timestamp: Math.floor(Date.now() / 1000),
      platform: 'javascript',
      level: 'error',
      release: 'procureflow-web@2.0.0',
      exception: {
        values: [
          {
            type: err.name || 'Error',
            value: err.message.slice(0, 1000),
          },
        ],
      },
      tags: {
        service: 'procureflow-web',
        pathname: window.location.pathname,
        ...(tags ?? {}),
      },
    }),
  ].join('\n');

  void fetch(parsed.envelopeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=procureflow-web/2.0.0, sentry_key=${parsed.publicKey}`,
    },
    body: envelope,
    keepalive: true,
  }).catch(() => {
    // Telemetry must never surface UI or console errors
  });
}
