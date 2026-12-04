import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({ledger:vi.fn(),redis:vi.fn()}));
vi.mock('@/lib/server/experience/ledger',()=>({experienceLedger:mocks.ledger,ExperienceError:class extends Error{}}));
vi.mock('@/lib/server/experience/redis',()=>({redisCommand:mocks.redis}));
import { GET as status } from './route';
import { POST as enqueue, GET as poll } from './tasks/route';
import { identityHash, newVisitor } from '@/lib/server/experience/identity';

beforeEach(()=>{
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL','');
  vi.stubEnv('NODE_ENV','production');vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_BILLING_VERIFIED','true');
  vi.stubEnv('EXPERIENCE_COOKIE_SECRET','test-network-hmac-secret-at-least-thirty-two-characters');
  vi.stubEnv('EXPERIENCE_TRUSTED_IP_HEADER','x-real-ip');vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER','');vi.stubEnv('VERCEL','');
  vi.stubEnv('EXPERIENCE_ACCOUNTS',JSON.stringify([{id:'test',apiKey:'test-only-not-a-real-key',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',verifiedBudgetCny:10,expiresAt:'2050-01-01T00:00:00.000Z'}]));
  mocks.redis.mockResolvedValue(1);mocks.ledger.mockResolvedValue({enabled:true,available:true,remaining:15,globalRemaining:400});
});
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
const headers={'origin':'https://example.com','x-real-ip':'203.0.113.1','x-forwarded-for':'198.51.100.9'};

it('rate limits new credentials and associates them with the server-trusted address',async()=>{
  const response=await status(new Request('https://example.com/api/experience',{headers}));
  expect(response.status).toBe(200);expect(response.headers.get('set-cookie')).toContain('HttpOnly');
  expect(mocks.redis).toHaveBeenCalledTimes(2);
  expect(mocks.ledger).toHaveBeenCalledWith('status',expect.any(String),{ip:identityHash('ip:203.0.113.1')});
  expect(JSON.stringify(mocks.redis.mock.calls)).not.toContain('203.0.113.1');
});

it('uses the same network identity after a new cookie is issued',async()=>{
  await status(new Request('https://example.com/api/experience',{headers}));
  await status(new Request('https://example.com/api/experience',{headers}));
  expect(mocks.ledger.mock.calls[0][1]).not.toBe(mocks.ledger.mock.calls[1][1]);
  expect(mocks.ledger.mock.calls[0][2].ip).toBe(mocks.ledger.mock.calls[1][2].ip);
  expect(mocks.redis.mock.calls[0][0][3]).toBe(mocks.redis.mock.calls[2][0][3]);
});

it.each(['status','poll'])('blocks excessive signed %s reads before touching the task ledger',async endpoint=>{
  const visitor=newVisitor(new Request('https://example.com'));
  mocks.redis.mockResolvedValueOnce(0);
  const path=endpoint==='status'?'/api/experience':'/api/experience/tasks?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb';
  const response=await (endpoint==='status'?status:poll)(new Request('https://example.com'+path,
    {headers:{...headers,cookie:visitor.cookie.split(';')[0]}}));
  expect(response.status).toBe(429);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect((await response.json()).message).toContain('查询过于频繁');
  expect(mocks.ledger).not.toHaveBeenCalled();
  expect(mocks.redis.mock.calls[0][0].slice(-3)).toEqual([3000,120,6000]);
});

it('uses one read bucket for status and queue polling with the same signed credential',async()=>{
  const visitor=newVisitor(new Request('https://example.com'));
  const signedHeaders={...headers,cookie:visitor.cookie.split(';')[0]};
  expect((await status(new Request('https://example.com/api/experience',{headers:signedHeaders}))).status).toBe(200);
  expect((await poll(new Request('https://example.com/api/experience/tasks?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb',
    {headers:signedHeaders}))).status).toBe(200);
  expect(mocks.redis.mock.calls[0][0]).toEqual(mocks.redis.mock.calls[1][0]);
});

it('does not consume shared query allowance when an anonymous credential request is already blocked',async()=>{
  mocks.redis.mockResolvedValueOnce(0);
  const rejected=await status(new Request('https://example.com/api/experience',{headers}));
  expect(rejected.status).toBe(429);
  expect(mocks.redis).toHaveBeenCalledTimes(1);
  expect(mocks.redis.mock.calls[0][0][3]).toContain(':identity:');
  expect(mocks.ledger).not.toHaveBeenCalled();
  const visitor=newVisitor(new Request('https://example.com'));
  const accepted=await status(new Request('https://example.com/api/experience',
    {headers:{...headers,cookie:visitor.cookie.split(';')[0]}}));
  expect(accepted.status).toBe(200);
  expect(mocks.redis.mock.calls[1][0][3]).toContain(':read:');
});

it('short-circuits queued reads when shared service is disabled without touching Redis',async()=>{
  vi.stubEnv('EXPERIENCE_ENABLED','false');
  const visitor=newVisitor(new Request('https://example.com'));
  const response=await poll(new Request('https://example.com/api/experience/tasks?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb',
    {headers:{...headers,cookie:visitor.cookie.split(';')[0]}}));
  expect(response.status).toBe(503);
  expect(mocks.redis).not.toHaveBeenCalled();expect(mocks.ledger).not.toHaveBeenCalled();
});

it('passes only the trusted network identity to the queue when a client supplies a forged forwarding header',async()=>{
  const base=new Request('https://example.com/api/experience',{headers});
  const visitor=newVisitor(base);
  const request=new Request('https://example.com/api/experience/tasks',{method:'POST',headers:{...headers,cookie:visitor.cookie.split(';')[0],'content-type':'application/json'},body:JSON.stringify({id:'6f3fe204-9cb2-4e7a-8399-788e5759d7fb',target:'mermaid'})});
  const response=await enqueue(request);
  expect(response.status).toBe(200);
  expect(mocks.ledger).toHaveBeenCalledWith('enqueue',visitor.id,expect.objectContaining({ip:identityHash('ip:203.0.113.1')}));
});

it('fails closed when production has no trusted source header and does not call the ledger',async()=>{
  vi.stubEnv('EXPERIENCE_TRUSTED_IP_HEADER','');
  const response=await status(new Request('https://example.com/api/experience',{headers}));
  expect(response.status).toBe(503);expect(mocks.ledger).not.toHaveBeenCalled();expect(mocks.redis).not.toHaveBeenCalled();
});

it('advertises a Qwen-only deployment and queues that model when the client omits a selection',async()=>{
  vi.stubEnv('EXPERIENCE_MODELS',JSON.stringify([{id:'qwen4-max',label:'Qwen4-Max',accountIds:['test'],
    inputCnyPerMillion:10,outputCnyPerMillion:30,outputReserveTokens:262144,imageReserveCny:18}]));
  const base=new Request('https://example.com/api/experience',{headers});
  const response=await status(base);
  expect((await response.json()).models).toEqual([{id:'qwen4-max',label:'Qwen4-Max',supportsImage:true,isDefault:true,available:true}]);
  const visitor=newVisitor(base);
  const queued=await enqueue(new Request('https://example.com/api/experience/tasks',{method:'POST',
    headers:{...headers,cookie:visitor.cookie.split(';')[0],'content-type':'application/json'},
    body:JSON.stringify({id:'6f3fe204-9cb2-4e7a-8399-788e5759d7fb',target:'excalidraw'})}));
  expect(queued.status).toBe(200);
  expect(mocks.ledger).toHaveBeenLastCalledWith('enqueue',visitor.id,expect.objectContaining({model:expect.objectContaining({id:'qwen4-max',textCost:9175040})}));
});

it('lists Ultra and ERNIE with verified capabilities without exposing the server key',async()=>{
  vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_API_KEY','private-openrouter-fixture-key');
  vi.stubEnv('EXPERIENCE_BILLING_VERIFIED','false');
  vi.stubEnv('EXPERIENCE_DAILY_BUDGET_CNY','0');
  const response=await status(new Request('https://example.com/api/experience',{headers}));
  const body=await response.json();
  expect(response.status).toBe(200);
  expect(body.models).toEqual([{id:'nvidia/nemotron-3-ultra-550b-a55b:free',label:'Nemotron 3 Ultra',
    supportsImage:false,supportsThinking:true,isDefault:true,available:true},
    {id:'baidu/ernie-5.5-flash-preview:free',label:'ERNIE 5.5 Flash Preview',supportsImage:false,isDefault:false,available:true}]);
  expect(JSON.stringify(body)).not.toContain('private-openrouter-fixture-key');
});
