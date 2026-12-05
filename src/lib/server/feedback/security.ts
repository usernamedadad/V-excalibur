import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { isIP } from 'node:net';
import { getRedisClient } from '@/lib/redis';

export class FeedbackError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export const ADMIN_COOKIE = 'vex_feedback_admin';
export const SESSION_SECONDS = 8 * 3600;
const derive = promisify(scrypt);

export function feedbackEnabled() {
  return process.env.FEEDBACK_ENABLED === 'true'
    && /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(process.env.FEEDBACK_PASSWORD_HASH || '')
    && (process.env.FEEDBACK_SESSION_SECRET?.length || 0) >= 32;
}
export function requireFeedback() {
  if (!feedbackEnabled()) throw new FeedbackError('反馈服务暂不可用，请稍后再试', 503);
}
function digest(value: string) {
  return createHmac('sha256', process.env.FEEDBACK_SESSION_SECRET!).update(value).digest('hex');
}
export async function limitFeedback(request: Request, kind: 'submit' | 'login' | 'read') {
  requireFeedback();
  const header = process.env.PUBLIC_API_TRUSTED_IP_HEADER || process.env.EXPERIENCE_TRUSTED_IP_HEADER
    || (process.env.VERCEL === '1' ? 'x-forwarded-for' : '');
  const raw = header ? request.headers.get(header)?.split(',')[0]?.trim() : undefined;
  if (!raw || !isIP(raw)) throw new FeedbackError('无法确认请求来源，请稍后再试', 503);
  const ip = digest(isIP(raw) === 6 ? new URL(`http://[${raw}]`).hostname : raw);
  const [limit, globalLimit, ttl] = kind === 'login' ? [5, 30, 900]
    : kind === 'submit' ? [5, 100, 3600] : [120, 1200, 60];
  const script = `for i,k in ipairs(KEYS) do if tonumber(redis.call('GET',k) or '0')>=tonumber(ARGV[i]) then return 0 end end
for _,k in ipairs(KEYS) do if redis.call('INCR',k)==1 then redis.call('EXPIRE',k,ARGV[3]) end end return 1`;
  const result = await getRedisClient().eval(script,
    [`vex:{feedback-rate}:${kind}:${ip}`, `vex:{feedback-rate}:${kind}:global`], [limit, globalLimit, ttl]);
  if (Number(result) !== 1) throw new FeedbackError('操作过于频繁，请稍后再试', 429);
}
export async function verifyPassword(password: string) {
  requireFeedback();
  const [salt, expected] = process.env.FEEDBACK_PASSWORD_HASH!.split(':');
  const actual = await derive(password, salt, 64) as Buffer;
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
function sessionKey(token: string) {
  const version = createHash('sha256').update(process.env.FEEDBACK_PASSWORD_HASH!).digest('hex').slice(0, 16);
  return `vex:feedback:session:${version}:${digest(token)}`;
}
export function adminToken(request: Request) {
  const token = request.headers.get('cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(ADMIN_COOKIE + '='))?.slice(ADMIN_COOKIE.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}
export function sessionCookie(token: string, clear = false) {
  return `${ADMIN_COOKIE}=${token}; Path=/api/feedback/admin; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : SESSION_SECONDS}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}
export async function createAdminSession() {
  const token = randomBytes(32).toString('hex');
  await getRedisClient().set(sessionKey(token), 'valid', { ex: SESSION_SECONDS });
  return token;
}
export async function requireAdmin(request: Request) {
  requireFeedback();
  const token = adminToken(request);
  if (!token || await getRedisClient().get(sessionKey(token)) !== 'valid') throw new FeedbackError('请先登录', 401);
  await limitFeedback(request, 'read');
}
export async function closeAdminSession(request: Request) {
  requireFeedback();
  const token = adminToken(request);
  if (token) await getRedisClient().del(sessionKey(token));
}
export function feedbackFailure(error: unknown) {
  const known = error instanceof FeedbackError;
  return Response.json({ message: known ? error.message : '反馈服务暂不可用，请稍后再试' },
    { status: known ? error.status : 503, headers: { 'Cache-Control': 'no-store' } });
}
