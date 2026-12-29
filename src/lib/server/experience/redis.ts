import { getRedisClient } from '@/lib/redis';

/** No memory fallback: all instances must agree on grants, budgets and leases. */
export async function redisCommand<T>(command:Array<string|number>):Promise<T> {
  const redis=getRedisClient();
  if (command[0]==='EVAL') {
    const count=Number(command[2]);
    if (!Number.isSafeInteger(count) || count<0 || command.length<3+count) throw new Error('Redis 命令无效');
    const result=await redis.eval<Array<string|number>,T>(String(command[1]),
      command.slice(3,3+count).map(String),command.slice(3+count));
    if (result===null || result===undefined) throw new Error('体验服务暂不可用');
    return result;
  }
  if (command[0]==='DEL' && command.length>1) return await redis.del(...command.slice(1).map(String)) as T;
  if (command[0]==='HGETALL' && command.length===2) {
    const fields:unknown=await redis.hgetall(String(command[1]));
    if (fields===null || fields===undefined) return [] as T;
    if (Array.isArray(fields)) return fields as T;
    if (typeof fields==='object') {
      return Object.entries(fields as Record<string,unknown>).flatMap(([k,v])=>[k,String(v)]) as T;
    }
    throw new Error('体验服务暂不可用');
  }
  throw new Error('Redis 命令不受支持');
}
