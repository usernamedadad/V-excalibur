import { createRequestLifetime } from './requestLifetime';

const windowSeconds = 3600;
const localCounts = new Map<string, { count: number; expires: number }>();
const limitScript = `
local individual=tonumber(redis.call('GET',KEYS[1]) or '0')
local global=tonumber(redis.call('GET',KEYS[2]) or '0')
local individualWindow=tonumber(ARGV[4]) or tonumber(ARGV[3])
if individual>=tonumber(ARGV[1]) then return {0,math.max(1,redis.call('TTL',KEYS[1]))} end
if global>=tonumber(ARGV[2]) then return {0,math.max(1,redis.call('TTL',KEYS[2]))} end
for index,key in ipairs(KEYS) do
  if redis.call('INCR',key)==1 then redis.call('EXPIRE',key,index==1 and individualWindow or ARGV[3]) end
end
return {1,0}`;

function unavailable() {
  return Response.json({ success: false, message: '服务暂未完成公开访问保护配置，请稍后再试' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

function blocked(seconds: number) {
  return Response.json({ success: false, message: '请求过于频繁，请稍后再试' },
    { status: 429, headers: { 'Retry-After': String(Math.max(1, seconds)), 'Cache-Control': 'no-store' } });
}

/** Explicitly for one persistent process/container; no IP header is trusted by
 * default. A global cap cannot be bypassed by forging client identities. */
function singleInstanceGuard(): Response | undefined {
  const max = Number(process.env.PUBLIC_API_GLOBAL_HOURLY_LIMIT || 300);
  if (!Number.isSafeInteger(max) || max < 1 || max > 100000) return unavailable();
  const now = Date.now(), before = localCounts.get('global');
  const record = before && before.expires > now ? before : { count: 0, expires: now + windowSeconds * 1000 };
  if (record.count >= max) return blocked(Math.ceil((record.expires - now) / 1000));
  record.count++; localCounts.set('global', record);
}

/** Edge-compatible guard before request bodies and model work. Redis shares the
 * counters across instances. A platform firewall is an explicit operator mode;
 * request headers cannot disable protection. Local development keeps its limits. */
export async function publicApiGuard(request: Request): Promise<Response | undefined> {
  const pathname = new URL(request.url).pathname;
  if (process.env.NODE_ENV !== 'production' || !pathname.startsWith('/api/')
    || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return;
  const mode = process.env.PUBLIC_API_PROTECTION || 'redis';
  if (mode === 'platform') return;
  if (mode === 'single-instance') return singleInstanceGuard();
  if (mode !== 'redis') return unavailable();
  const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const trustedHeader = process.env.VERCEL === '1' ? 'x-forwarded-for' : process.env.PUBLIC_API_TRUSTED_IP_HEADER?.toLowerCase();
  if (!url || !token || !/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/.test(url)
    || !trustedHeader || !/^[a-z0-9-]{1,80}$/.test(trustedHeader)) return unavailable();
  const ip = request.headers.get(trustedHeader)?.split(',')[0]?.trim();
  if (!ip || ip.length > 80 || !/^[0-9a-f:.]+$/i.test(ip)) return unavailable();
  const personal = Number(process.env.PUBLIC_API_HOURLY_LIMIT || 120);
  const global = Number(process.env.PUBLIC_API_GLOBAL_HOURLY_LIMIT || 3000);
  // These routes enforce signed-browser quotas, burst controls and atomic leases.
  // Use a generous minute bucket for all shared writes, including malformed ones.
  // An hourly shared-IP bucket would penalize unrelated campus visitors.
  const shared = pathname === '/api/experience/tasks' || pathname === '/api/experience/generate';
  if (![personal, global].every(n => Number.isSafeInteger(n) && n > 0 && n <= 100000) || global < personal) return unavailable();
  let lifetime: ReturnType<typeof createRequestLifetime> | undefined;
  try {
    lifetime = createRequestLifetime(request.signal, 3000);
    const bytes = new TextEncoder().encode(ip);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const key = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
    const response = await fetch(url, { method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: lifetime.signal,
      body: JSON.stringify(['EVAL', limitScript, 2, `{autoflow-api}:${shared?'burst':'ip'}:${key}`, '{autoflow-api}:global',
        shared?240:personal, global, windowSeconds,...(shared?[60]:[])]) });
    if (!response.ok) {
      lifetime.abort();
      await response.body?.cancel().catch(() => {});
      return unavailable();
    }
    const data = await response.json();
    if (data.error || !Array.isArray(data.result) || ![0, 1].includes(data.result[0])
      || !Number.isSafeInteger(data.result[1]) || data.result[1] < 0) return unavailable();
    if (data.result[0] === 0) return blocked(data.result[1]);
  } catch { return unavailable(); }
  finally { lifetime?.dispose(); }
}
