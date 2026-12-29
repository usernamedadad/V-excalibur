import { afterEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({construct:vi.fn(),eval:vi.fn(),del:vi.fn(),hgetall:vi.fn()}));
vi.mock('@upstash/redis',()=>({Redis:class {
  eval=mocks.eval;del=mocks.del;hgetall=mocks.hgetall;
  constructor(options:unknown){mocks.construct(options);}
}}));
import { getRedisClient } from './redis';
import { redisCommand } from './server/experience/redis';

afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
function configure(token='fixture-token'){
  vi.stubEnv('UPSTASH_REDIS_REST_URL','https://fixture-db.upstash.io');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN',token);
}

it('requires valid server credentials before creating a client',()=>{
  vi.stubEnv('UPSTASH_REDIS_REST_URL','');vi.stubEnv('UPSTASH_REDIS_REST_TOKEN','');
  expect(()=>getRedisClient()).toThrow('暂不可用');
  vi.stubEnv('UPSTASH_REDIS_REST_URL','https://other.example');vi.stubEnv('UPSTASH_REDIS_REST_TOKEN','fixture');
  expect(()=>getRedisClient()).toThrow('暂不可用');
  expect(mocks.construct).not.toHaveBeenCalled();
});

it('reuses the client and disables retries and deserialization for the Lua ledger',()=>{
  configure();const client=getRedisClient();
  expect(getRedisClient()).toBe(client);
  expect(mocks.construct).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    retry:false,enableAutoPipelining:false,automaticDeserialization:false,cache:'no-store',
  }));
  configure('rotated-fixture');expect(getRedisClient()).not.toBe(client);
});

it('preserves the existing atomic script arguments and raw JSON result',async()=>{
  configure();mocks.eval.mockResolvedValue('{"remaining":15}');
  expect(await redisCommand(['EVAL','return ARGV[1]',2,'a','b','{"remaining":15}'])).toBe('{"remaining":15}');
  expect(mocks.eval).toHaveBeenCalledWith('return ARGV[1]',['a','b'],['{"remaining":15}']);
});

it('does not resend transactions on an ambiguous network failure',async()=>{
  configure();mocks.eval.mockRejectedValue(new Error('network failure'));
  await expect(redisCommand(['EVAL','return 1',1,'a'])).rejects.toThrow('network failure');
  expect(mocks.eval).toHaveBeenCalledOnce();
});

it('fails closed on an aborted command and preserves scoped test cleanup',async()=>{
  configure();mocks.eval.mockResolvedValue(null);
  await expect(redisCommand(['EVAL','return 1',1,'a'])).rejects.toThrow('暂不可用');
  mocks.del.mockResolvedValue(1);
  expect(await redisCommand(['DEL','test-only-key'])).toBe(1);
  expect(mocks.del).toHaveBeenCalledWith('test-only-key');
});

it('preserves the statistics endpoint hash format, including missing hashes and object responses',async()=>{
  configure();
  mocks.hgetall
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(['stats:dispatched','3'])
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({'stats:dispatched':'5','stats:failed':'1'});
  expect(await redisCommand(['HGETALL','missing'])).toEqual([]);
  expect(await redisCommand(['HGETALL','ledger'])).toEqual(['stats:dispatched','3']);
  expect(await redisCommand(['HGETALL','null-hash'])).toEqual([]);
  expect(await redisCommand(['HGETALL','object-hash'])).toEqual(['stats:dispatched','5','stats:failed','1']);
});
