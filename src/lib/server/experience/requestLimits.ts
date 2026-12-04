import { isIP } from 'node:net';
import { identityHash, visitorId } from './identity';
import { redisCommand } from './redis';
import { ExperienceError } from './ledger';
import { experienceConfig } from './config';

/** Never accept a client-selected address. The deployment proxy must overwrite this header. */
export function experienceIpHash(request: Request) {
  const header = process.env.EXPERIENCE_TRUSTED_IP_HEADER || process.env.PUBLIC_API_TRUSTED_IP_HEADER
    || (process.env.VERCEL === '1' ? 'x-forwarded-for' : '');
  if (!header && process.env.NODE_ENV !== 'production') return identityHash('ip:development-loopback');
  if (!/^[a-z0-9-]{1,80}$/i.test(header)) throw new Error('共享体验未配置可信网络来源');
  const raw = request.headers.get(header)?.split(',')[0]?.trim() || '';
  const version = isIP(raw);
  if (!version) throw new Error('共享体验无法验证网络来源');
  // URL normalization collapses equivalent IPv6 spellings, including IPv4-mapped IPv6.
  let address = version === 6 ? new URL(`http://[${raw}]`).hostname.slice(1, -1) : raw;
  const mapped = address.match(/^::ffff:([a-f\d]{1,4}):([a-f\d]{1,4})$/i);
  if (mapped) {
    const words = mapped.slice(1).map(value => parseInt(value, 16));
    address = words.flatMap(value => [value >> 8, value & 255]).join('.');
  }
  if (version === 6 && !mapped) {
    // Group rotating IPv6 privacy addresses only for the network burst guard.
    const [head, tail] = address.split('::');
    const left = head.split(':').filter(Boolean), right = (tail || '').split(':').filter(Boolean);
    const words = tail === undefined ? left : [...left, ...Array(8-left.length-right.length).fill('0'), ...right];
    address = words.slice(0,4).map(word => parseInt(word,16).toString(16)).join(':') + '::/64';
  }
  return identityHash(`ip:${address}`);
}

export const experienceRateScript = `
for index,key in ipairs(KEYS) do
 if tonumber(redis.call('GET',key) or '0')>=tonumber(ARGV[index]) then return 0 end
end
for _,key in ipairs(KEYS) do
 if redis.call('INCR',key)==1 then redis.call('EXPIRE',key,60) end
end
return 1`;

/** Limit new credentials too: deleting cookies must not create an unlimited issuance endpoint. */
export async function assertExperienceRate(request: Request, operation: 'identity' | 'enqueue' | 'read') {
  if (!experienceConfig().enabled) return;
  const ip = experienceIpHash(request);
  const uid = operation !== 'identity' ? visitorId(request) : undefined;
  if (operation === 'enqueue' && !uid) throw new ExperienceError('浏览器体验凭证已失效，请重试并允许本站 Cookie');
  const prefix = `autoflow:{experience-rate}:${operation}`;
  // The network ceiling catches floods; ordinary users have separate minute limits.
  const keys = [`${prefix}:${ip}`, ...(uid ? [`${prefix}:visitor:${identityHash(uid)}`] : [])];
  // One queue polls at most ~50 times/minute. Leave room for status refreshes,
  // while sharing a separate flood ceiling across campus/company exits.
  const limits = operation === 'read' ? [3000, ...(uid ? [120] : []), 6000]
    : [operation === 'identity' ? 60 : 120, ...(uid ? [12] : [])];
  if (operation === 'read') keys.push(`${prefix}:global`);
  const allowed = await redisCommand<number>(['EVAL', experienceRateScript, keys.length,
    ...keys, ...limits]);
  if (allowed !== 1) throw new ExperienceError(operation === 'read' ? '查询过于频繁，请稍后再试' : '请求提交过于频繁，请稍后再试');
}
