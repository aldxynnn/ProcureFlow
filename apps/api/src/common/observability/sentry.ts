import { randomUUID } from 'node:crypto';

interface ParsedSentryDsn {
  envelopeUrl: string;
  publicKey: string;
  dsn: string;
}

function parseDsn(raw: string | undefined): ParsedSentryDsn | null {
  const dsn = raw?.trim();
  if (!dsn) return null;
  try {
    const parsed = new URL(dsn);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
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

export function isSentryEnabled(): boolean {
  return Boolean(parseDsn(process.env.SENTRY_DSN));
}

export function captureServerException(
  error: unknown,
  context?: {
    requestId?: string;
    orgId?: string | null;
    method?: string;
    path?: string;
    statusCode?: number;
  },
): void {
  const parsed = parseDsn(process.env.SENTRY_DSN);
  if (!parsed) return;

  const err =
    error instanceof Error ? error : new Error(String(error ?? 'Unknown error'));
  const eventId = randomUUID().replace(/-/g, '');
  const now = new Date().toISOString();

  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: now,
    dsn: parsed.dsn,
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const eventPayload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'node',
    level: 'error',
    environment: process.env.NODE_ENV ?? 'production',
    release: 'procureflow-api@2.0.0',
    exception: {
      values: [
        {
          type: err.name || 'Error',
          value: err.message.slice(0, 1000),
        },
      ],
    },
    tags: {
      service: 'procureflow-api',
      ...(context?.requestId ? { request_id: context.requestId } : {}),
      ...(context?.orgId ? { organization_id: context.orgId } : {}),
      ...(context?.method ? { http_method: context.method } : {}),
      ...(context?.statusCode
        ? { http_status: String(context.statusCode) }
        : {}),
    },
    extra: {
      path: context?.path ?? null,
    },
  });

  const body = `${envelopeHeader}\n${itemHeader}\n${eventPayload}`;

  void fetch(parsed.envelopeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=procureflow/2.0.0, sentry_key=${parsed.publicKey}`,
    },
    body,
    signal: AbortSignal.timeout(3000),
  }).catch(() => {
    // Telemetry errors must never disrupt API availability
  });
}
