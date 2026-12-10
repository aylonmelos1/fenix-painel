import express, { type Express, type NextFunction, type Request, type Response } from 'express';

export function installHttpMiddleware(app: Express) {
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.set({
      'Cache-Control': 'private, no-store, no-cache, max-age=0, must-revalidate',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store'
    });
    res.vary('Cookie');
    next();
  });
  app.use(express.json({ limit: '256kb' }));
}

export type RateLimiterOptions = {
  max: number;
  windowMs?: number;
  message?: string;
  key?: (req: Request, res: Response) => string;
  skip?: (req: Request, res: Response) => boolean;
};

const DEFAULT_RATE_LIMIT_MESSAGE = 'Limite de requisições excedido. Tente novamente em instantes.';

export function createRateLimiter({ max, windowMs = 60_000, message = DEFAULT_RATE_LIMIT_MESSAGE, key, skip }: RateLimiterOptions) {
  const requests = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (skip?.(req, res)) return next();
    const bucket = key ? key(req, res) : (res.locals?.user?.id as string) || req.ip || 'anonymous';
    const now = Date.now();
    const recent = (requests.get(bucket) || []).filter((time) => now - time < windowMs);

    if (recent.length >= max) {
      requests.set(bucket, recent);
      return res.status(429).json({ error: message });
    }

    recent.push(now);
    requests.set(bucket, recent);

    if (requests.size > 500) {
      for (const [other, times] of requests.entries()) {
        const live = times.filter((time) => now - time < windowMs);
        if (live.length === 0) requests.delete(other);
        else requests.set(other, live);
      }
    }

    next();
  };
}
