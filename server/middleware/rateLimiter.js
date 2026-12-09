import { config } from '../config.js';

/**
 * Lightweight in-memory sliding-window rate limiter keyed by client IP.
 * Protects LLM endpoints from accidental request floods.
 */
export function createRateLimiter({
  windowMs = config.rateLimitWindowMs,
  maxRequests = config.rateLimitMaxRequests,
} = {}) {
  const hits = new Map();

  // Periodically prune expired entries so memory remains bounded
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(ip);
      else hits.set(ip, fresh);
    }
  }, Math.max(windowMs, 30_000));
  timer.unref?.();

  return function rateLimiter(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(ip) || []).filter((t) => t > cutoff);

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.ceil((recent[0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(retryAfterSec, 1)));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before sending more requests.',
        retryAfterSeconds: Math.max(retryAfterSec, 1),
      });
    }

    recent.push(now);
    hits.set(ip, recent);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - recent.length)));
    return next();
  };
}
