import {
  Injectable,
  HttpException,
  HttpStatus,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_LIMIT = 120;

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, BucketEntry>();

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<{
      ip?: string;
      method?: string;
      route?: { path?: string };
      principal?: { userId?: string };
    }>();
    const res = http.getResponse<{ setHeader?: (name: string, value: string) => void }>();

    const actorKey = req.principal?.userId ?? req.ip ?? 'anonymous';
    const routeKey = `${req.method ?? 'GET'}:${req.route?.path ?? 'unknown'}`;
    const bucketKey = `${actorKey}:${routeKey}`;

    const now = Date.now();
    const existing = this.buckets.get(bucketKey);
    if (!existing || existing.resetAtMs <= now) {
      this.buckets.set(bucketKey, { count: 1, resetAtMs: now + DEFAULT_WINDOW_MS });
      return true;
    }

    existing.count += 1;
    if (existing.count > DEFAULT_LIMIT) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
      res?.setHeader?.('Retry-After', String(retryAfterSeconds));
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please retry after the advertised interval.',
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
