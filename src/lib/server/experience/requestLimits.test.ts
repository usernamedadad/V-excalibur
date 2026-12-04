import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LuaLedgerHarness } from '@/test/luaLedgerHarness';
import { identityHash, newVisitor } from './identity';
const mocks=vi.hoisted(()=>({redis:vi.fn()}));
vi.mock('./redis',()=>({redisCommand:mocks.redis}));
import { assertExperienceRate, experienceIpHash, experienceRateScript } from './requestLimits';

beforeEach(()=>{
  vi.stubEnv('EXPERIENCE_COOKIE_SECRET','test-network-hmac-secret-at-least-thirty-two-characters');
  vi.stubEnv('EXPERIENCE_TRUSTED_IP_HEADER','x-real-ip');
  vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER','');vi.stubEnv('VERCEL','');
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_BILLING_VERIFIED','true');
  vi.stubEnv('EXPERIENCE_ACCOUNTS',JSON.stringify([{id:'test',apiKey:'test-only-not-a-real-key',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',verifiedBudgetCny:10,expiresAt:'2050-01-01T00:00:00.000Z'}]));
  mocks.redis.mockResolvedValue(1);
});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();vi.resetAllMocks();});
const request=(ip='203.0.113.1',extra:Record<string,string>={})=>new Request('https://example.com/api/experience',{
  headers:{'x-real-ip':ip,cookie:newVisitor(new Request('https://example.com')).cookie.split(';')[0],...extra}});

it('ignores arbitrary forwarded IP claims and sends only HMAC identifiers to Redis',async()=>{
  const req=request('203.0.113.1',{'x-forwarded-for':'198.51.100.3'});
  expect(experienceIpHash(req)).toBe(identityHash('ip:203.0.113.1'));
  await assertExperienceRate(req,'identity');
  const command=mocks.redis.mock.calls[0][0];
  expect(command[3]).not.toContain('203.0.113.1');expect(command.at(-1)).toBe(60);
});

it('normalizes alternate IPv6 spellings and IPv4-mapped addresses to the same quota identity',()=>{
  expect(experienceIpHash(request('2001:0db8:0000:0000:0000:0000:0000:0001'))).toBe(experienceIpHash(request('2001:db8::1')));
  expect(experienceIpHash(request('::ffff:203.0.113.1'))).toBe(experienceIpHash(request('203.0.113.1')));
  expect(experienceIpHash(request('::ffff:cb00:7101'))).toBe(experienceIpHash(request('203.0.113.1')));
});

it('fails closed without a trusted deployment header instead of trusting client X-Forwarded-For',()=>{
  vi.stubEnv('NODE_ENV','production');vi.stubEnv('EXPERIENCE_TRUSTED_IP_HEADER','');
  expect(()=>experienceIpHash(request('203.0.113.1',{'x-forwarded-for':'198.51.100.3'}))).toThrow('可信网络来源');
  vi.stubEnv('EXPERIENCE_TRUSTED_IP_HEADER','x-real-ip');
  expect(()=>experienceIpHash(request('not-an-ip'))).toThrow('无法验证');
});

it('shares rotating IPv6 privacy addresses within a /64 while separating other networks',()=>{
  expect(experienceIpHash(request('2001:db8:abcd:1234::1'))).toBe(experienceIpHash(request('2001:0db8:abcd:1234:aaaa:bbbb:cccc:dddd')));
  expect(experienceIpHash(request('2001:db8:abcd:1235::1'))).not.toBe(experienceIpHash(request('2001:db8:abcd:1234::1')));
  expect(experienceIpHash(request('::'))).toBe(experienceIpHash(request('::1')));
});

it('limits credential creation across new cookies and does not bypass a Redis outage',async()=>{
  await assertExperienceRate(request('203.0.113.1',{cookie:'autoflow_visitor=first'}),'identity');
  await assertExperienceRate(request('203.0.113.1',{cookie:'autoflow_visitor=second'}),'identity');
  expect(mocks.redis.mock.calls[0][0][3]).toBe(mocks.redis.mock.calls[1][0][3]);
  mocks.redis.mockResolvedValueOnce(0);await expect(assertExperienceRate(request(),'identity')).rejects.toThrow('频繁');
  mocks.redis.mockRejectedValueOnce(new Error('offline'));await expect(assertExperienceRate(request(),'enqueue')).rejects.toThrow('offline');
});

it('executes the actual Lua rate limit and allows fresh requests after its expiry',async()=>{
  const redis=new LuaLedgerHarness();vi.useFakeTimers();
  try {
    for(let i=0;i<6;i++)expect(await redis.eval(experienceRateScript,1,'rate-ip','6')).toBe(1);
    expect(await redis.eval(experienceRateScript,1,'rate-ip','6')).toBe(0);
    vi.advanceTimersByTime(60001);expect(await redis.eval(experienceRateScript,1,'rate-ip','6')).toBe(1);
  }finally{redis.close();}
});

it('gives browsers on one exit separate submission counters while sharing only the flood guard',async()=>{
  await assertExperienceRate(request(),'enqueue');await assertExperienceRate(request(),'enqueue');
  const [first,second]=mocks.redis.mock.calls.map(call=>call[0]);
  expect(first[2]).toBe(2);expect(first[3]).toBe(second[3]);expect(first[4]).not.toBe(second[4]);
  expect(first.slice(-2)).toEqual([120,12]);
  expect(first[3]).toContain('{experience-rate}');expect(first[4]).toContain('{experience-rate}');
});

it('rejects submission limiting without a signed browser credential',async()=>{
  await expect(assertExperienceRate(request('203.0.113.1',{cookie:''}),'enqueue')).rejects.toThrow('凭证');
  expect(mocks.redis).not.toHaveBeenCalled();
});

it('atomically limits each browser without consuming peers allowances when that browser is blocked',async()=>{
  const redis=new LuaLedgerHarness();vi.useFakeTimers();
  const run=(user:string)=>redis.eval(experienceRateScript,2,'network',user,'120','12');
  try {
    for(let i=0;i<12;i++)expect(await run('one')).toBe(1);
    for(let i=0;i<130;i++)expect(await run('one')).toBe(0);
    expect(await run('two')).toBe(1);
    vi.advanceTimersByTime(60001);expect(await run('one')).toBe(1);
  }finally{redis.close();}
});

it('keeps query buckets independent of submission and credential issuance limits',async()=>{
  const req=request();
  await assertExperienceRate(req,'read');await assertExperienceRate(req,'enqueue');
  const read=mocks.redis.mock.calls[0][0],write=mocks.redis.mock.calls[1][0];
  expect(read[2]).toBe(3);expect(read.slice(-3)).toEqual([3000,120,6000]);
  expect(read[3]).toContain(':read:');expect(read[3]).not.toBe(write[3]);
  expect(read[5]).toBe('autoflow:{experience-rate}:read:global');
});

it('allows ordinary queue polling and blocks abusive readers without spending peers query allowance',async()=>{
  const redis=new LuaLedgerHarness();vi.useFakeTimers();
  const run=(user:string,network='network')=>redis.eval(experienceRateScript,3,network,user,'global','3000','120','6000');
  try {
    for(let i=0;i<120;i++)expect(await run('one')).toBe(1);
    for(let i=0;i<150;i++)expect(await run('one')).toBe(0);
    // A different browser sharing the exit can still perform a full minute of polling.
    for(let i=0;i<50;i++)expect(await run('two')).toBe(1);
    vi.advanceTimersByTime(60001);expect(await run('one')).toBe(1);
  }finally{redis.close();}
});

it('enforces both network and site query ceilings even when browser identities change',async()=>{
  const redis=new LuaLedgerHarness();
  try {
    const run=(ip:string,user:string)=>redis.eval(experienceRateScript,3,ip,user,'global','2','2','3');
    expect(await run('network-one','one')).toBe(1);expect(await run('network-one','two')).toBe(1);
    expect(await run('network-one','new-cookie')).toBe(0);
    expect(await run('network-two','three')).toBe(1);
    expect(await run('network-three','four')).toBe(0);
  }finally{redis.close();}
});
