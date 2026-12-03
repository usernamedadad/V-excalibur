import { Redis } from '@upstash/redis';

let cached: {url:string;token:string;client:Redis} | undefined;

/** Server-only, lazy initialization: builds do not require live credentials. */
export function getRedisClient(): Redis {
  if (typeof window !== 'undefined') throw new Error('Redis 只能在服务端使用');
  const url=process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token=process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token || !/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/.test(url)) {
    throw new Error('体验服务暂不可用');
  }
  if (cached?.url===url && cached.token===token) return cached.client;
  const client=new Redis({url,token,
    // Retrying a dispatched Lua transaction can consume an allowance twice.
    retry:false,enableAutoPipelining:false,automaticDeserialization:false,
    signal:()=>AbortSignal.timeout(5000),cache:'no-store',
  });
  cached={url,token,client};
  return client;
}
