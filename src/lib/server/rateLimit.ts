type RateLimitRecord = {
  count: number;
  resetAt: number;
};

type RateLimitGlobal = typeof globalThis & {
  __autoflowRateLimits?: Map<string, RateLimitRecord>;
};

const globalRateLimit = globalThis as RateLimitGlobal;
const records = globalRateLimit.__autoflowRateLimits || new Map<string, RateLimitRecord>();

if (process.env.NODE_ENV !== "production") {
  globalRateLimit.__autoflowRateLimits = records;
}

export function checkRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const current = records.get(key);

  if (!current || current.resetAt <= now) {
    records.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true, retryAfter: 0 };
}

export function getRequestIp(request: Request): string {
  const trustedHeader = process.env.VERCEL === '1' ? 'x-forwarded-for' : process.env.PUBLIC_API_TRUSTED_IP_HEADER;
  if (trustedHeader) return request.headers.get(trustedHeader)?.split(',')[0]?.trim() || 'unknown';
  if (process.env.NODE_ENV === 'production') return 'unconfigured';
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}
