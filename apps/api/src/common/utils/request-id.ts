import { randomUUID } from 'node:crypto';
import { Injectable, NestMiddleware } from '@nestjs/common';

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{1,128}$/;

export function normalizeRequestId(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (SAFE_REQUEST_ID_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return randomUUID();
}

export interface StructuredRequestLog {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  requestId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  orgId: string | null;
}

export function buildStructuredRequestLog(
  req: any,
  statusCode: number,
  durationMs: number,
): StructuredRequestLog {
  const rawUrl = String(req.originalUrl ?? req.url ?? '/');
  const path = rawUrl.split('?')[0] || '/';
  const level: StructuredRequestLog['level'] =
    statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

  return {
    timestamp: new Date().toISOString(),
    level,
    requestId: String(req.requestId ?? ''),
    method: String(req.method ?? 'GET').toUpperCase(),
    path,
    statusCode,
    durationMs: Math.max(0, Math.round(durationMs * 100) / 100),
    orgId:
      typeof req.user?.organizationId === 'string'
        ? req.user.organizationId
        : null,
  };
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use = (req: any, res: any, next: () => void) => {
    const headerVal = Array.isArray(req.headers?.['x-request-id'])
      ? req.headers['x-request-id'][0]
      : req.headers?.['x-request-id'];
    const id = normalizeRequestId(headerVal);
    req.requestId = id;
    if (typeof res?.setHeader === 'function') {
      res.setHeader('x-request-id', id);
    }

    const startHr = process.hrtime.bigint();
    if (typeof res?.on === 'function') {
      res.on('finish', () => {
        if (process.env.NODE_ENV === 'test' && process.env.LOG_HTTP_IN_TEST !== 'true') {
          return;
        }
        const durationMs = Number(process.hrtime.bigint() - startHr) / 1_000_000;
        const entry = buildStructuredRequestLog(
          req,
          Number(res.statusCode ?? 200),
          durationMs,
        );
        process.stdout.write(`${JSON.stringify(entry)}\n`);
      });
    }

    next();
  };
}
