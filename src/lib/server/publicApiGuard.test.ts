import { afterEach, expect, it, vi } from 'vitest';
import { publicApiGuard } from './publicApiGuard';
import { LuaLedgerHarness } from '@/test/luaLedgerHarness';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const request = (headers: Record<string, string> = {}, method = 'POST') => new Request('https://app.example/api/excalidraw/stream', { method, headers });
function configure() {
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('PUBLIC_API_PROTECTION', 'redis'); vi.stubEnv('VERCEL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://test.upstash.io'); vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'server-token');
  vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER', 'x-real-ip');
}
it('releases a failed Redis response before disposing its deadline', async () => {
  configure(); const cancel = vi.fn(); let signal: AbortSignal | undefined;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    signal = init.signal as AbortSignal;
    return new Response(new ReadableStream({ cancel }), { status: 503 });
  }));
  expect((await publicApiGuard(request({ 'x-real-ip': '8.8.8.8' })))?.status).toBe(503);
  expect(signal?.aborted).toBe(true);
  expect(cancel).toHaveBeenCalledTimes(1);
});

it('blocks missing production protection before work, allowing health reads and local development', async () => {
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('PUBLIC_API_PROTECTION', 'redis'); vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  expect((await publicApiGuard(request()))?.status).toBe(503);
  expect(await publicApiGuard(request({}, 'GET'))).toBeUndefined();
  vi.stubEnv('NODE_ENV', 'development'); expect(await publicApiGuard(request())).toBeUndefined();
});
it('uses shared atomic counters and the trusted proxy header, not arbitrary forwarded IPs', async () => {
  configure(); const send = vi.fn().mockResolvedValue(Response.json({ result: [1, 0] })); vi.stubGlobal('fetch', send);
  expect(await publicApiGuard(request({ 'x-real-ip': '8.8.8.8', 'x-forwarded-for': '1.1.1.1' }))).toBeUndefined();
  const command = JSON.parse(send.mock.calls[0][1].body);
  expect(command[0]).toBe('EVAL'); expect(command[2]).toBe(2); expect(command.slice(5)).toEqual([120, 3000, 3600]);
  expect(command[3]).toMatch(/^\{autoflow-api\}:ip:[a-f0-9]{64}$/);
  send.mockResolvedValueOnce(Response.json({ result: [0, 60] }));
  const blocked = await publicApiGuard(request({ 'x-real-ip': '8.8.8.8', 'x-forwarded-for': '9.9.9.9' }));
  expect(blocked?.status).toBe(429); expect(blocked?.headers.get('retry-after')).toBe('60');
  expect(JSON.parse(send.mock.calls[1][1].body)[3]).toBe(command[3]);
});
it('fails closed for unavailable Redis, malformed results and unsafe administrator URLs', async () => {
  configure(); vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  expect((await publicApiGuard(request({ 'x-real-ip': '8.8.8.8' })))?.status).toBe(503);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: 'unexpected' })));
  expect((await publicApiGuard(request({ 'x-real-ip': '8.8.8.8' })))?.status).toBe(503);
  const send = vi.fn(); vi.stubGlobal('fetch', send); vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://private.example');
  expect((await publicApiGuard(request({ 'x-real-ip': '8.8.8.8' })))?.status).toBe(503); expect(send).not.toHaveBeenCalled();
});
it('allows operator-configured platform protection, never a caller-supplied bypass', async () => {
  configure(); vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  expect((await publicApiGuard(request({ 'public-api-protection': 'platform' })))?.status).toBe(503);
  vi.stubEnv('PUBLIC_API_PROTECTION', 'platform'); expect(await publicApiGuard(request())).toBeUndefined();
});
it('caps a single persistent instance globally without trusting forged identities and expires after an hour', async () => {
  configure(); vi.stubEnv('PUBLIC_API_PROTECTION', 'single-instance'); vi.stubEnv('PUBLIC_API_GLOBAL_HOURLY_LIMIT', '2');
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-27T00:00:00Z'));
  try {
    expect(await publicApiGuard(request({ 'x-forwarded-for': '8.8.8.8' }))).toBeUndefined();
    expect(await publicApiGuard(request({ 'x-forwarded-for': '1.1.1.1' }))).toBeUndefined();
    expect((await publicApiGuard(request({ 'x-forwarded-for': '9.9.9.9' })))?.status).toBe(429);
    vi.advanceTimersByTime(3600001);
    expect(await publicApiGuard(request())).toBeUndefined();
  } finally { vi.useRealTimers(); }
});

it('does not charge shared requests to a campus hourly bucket but still enforces the global cap',async()=>{
  configure();vi.stubEnv('PUBLIC_API_GLOBAL_HOURLY_LIMIT','130');
  const redis=new LuaLedgerHarness();
  vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>{
    const command=JSON.parse(init.body as string);
    const result=await redis.eval(command[1],command[2],...command.slice(3).map(String));
    return Response.json({result});
  }));
  const shared=(path='/api/experience/generate')=>new Request(`https://app.example${path}`,{method:'POST',headers:{'x-real-ip':'8.8.8.8'}});
  try {
    // Even a full pre-existing BYOK bucket must not lock unrelated shared visitors out.
    for(let i=0;i<120;i++)expect(await publicApiGuard(request({'x-real-ip':'8.8.8.8'}))).toBeUndefined();
    expect((await publicApiGuard(request({'x-real-ip':'8.8.8.8'})))?.status).toBe(429);
    for(let i=0;i<10;i++)expect(await publicApiGuard(shared(i%2?'/api/experience/tasks':'/api/experience/generate'))).toBeUndefined();
    expect((await publicApiGuard(shared()))?.status).toBe(429);
  }finally{redis.close();}
});

it('does not exempt caller-selected lookalike paths from the normal public guard',async()=>{
  configure();const send=vi.fn().mockResolvedValue(Response.json({result:[1,0]}));vi.stubGlobal('fetch',send);
  await publicApiGuard(new Request('https://app.example/api/experience/generate-other',{method:'POST',headers:{'x-real-ip':'8.8.8.8'}}));
  expect(JSON.parse(send.mock.calls[0][1].body).slice(5)).toEqual([120,3000,3600]);
});

it('bounds all shared writes for one minute including invalid requests without imposing an hourly campus allowance',async()=>{
  configure();const redis=new LuaLedgerHarness();vi.useFakeTimers();
  vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>{
    const command=JSON.parse(init.body as string);
    return Response.json({result:await redis.eval(command[1],command[2],...command.slice(3).map(String))});
  }));
  const invalid=()=>new Request('https://app.example/api/experience/tasks?id=invalid',{
    method:'DELETE',headers:{'x-real-ip':'8.8.8.8'}});
  try {
    for(let i=0;i<240;i++)expect(await publicApiGuard(invalid())).toBeUndefined();
    const blocked=await publicApiGuard(invalid());
    expect(blocked?.status).toBe(429);expect(blocked?.headers.get('retry-after')).toBe('60');
    vi.advanceTimersByTime(60001);
    expect(await publicApiGuard(invalid())).toBeUndefined();
  }finally{redis.close();vi.useRealTimers();}
});
