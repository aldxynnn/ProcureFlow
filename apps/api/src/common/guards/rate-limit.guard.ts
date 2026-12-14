import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const RATE_LIMIT_KEY = 'pf_rate_limit';

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  bucket?: string;
}

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);

interface WindowEntry {
  timestamps: number[];
  expiresAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private static readonly MAX_STORE_ENTRIES = 10_000;
  private static readonly store = new Map<string, WindowEntry>();
  private static lastSweep = Date.now();

  constructor(private readonly reflector: Reflector) {}

  static resetStoreForTests() {
    RateLimitGuard.store.clear();
  }

  private sweepExpired(now: number, force = false) {
    if (!force && now - RateLimitGuard.lastSweep < 30_000) return;
    RateLimitGuard.lastSweep = now;
    for (const [key, entry] of RateLimitGuard.store.entries()) {
      if (entry.expiresAt <= now) {
        RateLimitGuard.store.delete(key);
      }
    }
    if (RateLimitGuard.store.size >= RateLimitGuard.MAX_STORE_ENTRIES) {
      const overflow =
        RateLimitGuard.store.size - RateLimitGuard.MAX_STORE_ENTRIES + 1;
      let removed = 0;
      for (const key of RateLimitGuard.store.keys()) {
        RateLimitGuard.store.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;

    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const now = Date.now();
    this.sweepExpired(now);

    const forwarded = req.headers?.['x-forwarded-for'];
    const rawIp =
      (typeof forwarded === 'string'
        ? forwarded.split(',')[0]?.trim()
        : undefined) ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';

    const bucket =
      options.bucket ?? `${req.method}:${req.route?.path ?? req.url}`;
    const key = `${bucket}:${rawIp}`;
    const cutoff = now - options.windowMs;

    const current = RateLimitGuard.store.get(key);
    const activeTimestamps = current
      ? current.timestamps.filter((ts) => ts > cutoff)
      : [];

    if (activeTimestamps.length >= options.limit) {
      const oldest = activeTimestamps[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + options.windowMs - now) / 1000),
      );
      if (typeof res?.setHeader === 'function') {
        res.setHeader('X-RateLimit-Limit', String(options.limit));
        res.setHeader('X-RateLimit-Remaining', '0');
        res.setHeader('Retry-After', String(retryAfterSec));
      }
      throw new HttpException(
        {
          message: `Rate limit exceeded. Retry in ${retryAfterSec}s.`,
          retryAfterSeconds: retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    activeTimestamps.push(now);
    if (
      !RateLimitGuard.store.has(key) &&
      RateLimitGuard.store.size >= RateLimitGuard.MAX_STORE_ENTRIES
    ) {
      this.sweepExpired(now, true);
    }
    RateLimitGuard.store.delete(key);
    RateLimitGuard.store.set(key, {
      timestamps: activeTimestamps,
      expiresAt: now + options.windowMs,
    });

    if (typeof res?.setHeader === 'function') {
      res.setHeader('X-RateLimit-Limit', String(options.limit));
      res.setHeader(
        'X-RateLimit-Remaining',
        String(Math.max(0, options.limit - activeTimestamps.length)),
      );
    }

    return true;
  }
}
