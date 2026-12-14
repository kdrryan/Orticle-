import type { NextFunction, Request, Response } from 'express';
import { fail } from './response.ts';

interface Bucket {
  timestamps: number[];
}

const stores = new Map<string, Map<string, Bucket>>();

// R-72: Sliding-window rate limiter on sensitive routes
export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  const store = new Map<string, Bucket>();
  stores.set(options.name, store);

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const bucket = store.get(ip) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      fail(
        res,
        'RATE_LIMITED',
        options.message ?? 'Terlalu banyak permintaan. Coba lagi sebentar.',
        429,
      );
      return;
    }

    bucket.timestamps.push(now);
    store.set(ip, bucket);
    next();
  };
}
