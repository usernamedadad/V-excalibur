import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ledgerScript } from './ledgerScript';
import { experienceConfig, CALL_COST_MICRO, IMAGE_CALL_COST_MICRO } from './config';
import { newVisitor, visitorId } from './identity';
import { meteredStream } from './meteredStream';
import { withExperienceModelPolicy, enforceExperienceInput } from './modelPolicy';
import { LuaLedgerHarness } from '@/test/luaLedgerHarness';
let redis:LuaLedgerHarness;
const config={enabled:true,dailyRequests:200,personalDailyRequests:10,accountConcurrency:2,globalConcurrency:4,cost:CALL_COST_MICRO,imageCost:IMAGE_CALL_COST_MICRO,dailyBudget:40_000_000,
  accounts:[{id:'a',budget:100_000_000,expiresAt:Date.now()+86400_000},{id:'b',budget:100_000_000,expiresAt:Date.now()+86400_000}]};
const run=async(op:string,uid='u',args:Record<string,unknown>={},settings=config)=>JSON.parse(await redis.eval(ledgerScript,1,'test',JSON.stringify({op,uid,ip:'ip',config:settings,...args})));
it('keeps the lease alive for the chosen thinking deadline and caps it at server policy',async()=>{
  const now=Date.now();vi.useFakeTimers();vi.setSystemTime(now);
  const settings={...config,requestTimeoutMs:1_800_000};
  for(const [id,timeoutMs,expected]of [['short',300_000,300_000],['thinking',1_800_000,1_800_000],['over',9_000_000,1_800_000]] as const){
    await run('enqueue','u',{id,target:'excalidraw'},settings);await run('poll','u',{id},settings);
    await run('begin','u',{id,target:'excalidraw',timeoutMs},settings);
    const task=JSON.parse((await redis.hget('test','t:'+id))!);
    expect(task.deadline).toBe(now+expected+15000);
    await run('settle','u',{id,outcome:'succeeded'},settings);
  }
});
beforeEach(async()=>{redis=new LuaLedgerHarness();vi.unstubAllEnvs();});
afterEach(()=>{redis.close();vi.useRealTimers();});

it('starts anonymously without support or grants, with a personal and global daily allowance',async()=>{
  const statuses=await Promise.all(Array.from({length:10},(_,index)=>run('status',`browser-${index}`)));
  expect(statuses.every(result=>result.available && result.remaining===10 && result.globalRemaining===200)).toBe(true);
  expect(await redis.hget('test','stats:grants')).toBeUndefined();
  expect(await redis.hget('test','stats:supports')).toBeUndefined();
});

it('defaults to fifteen personal calls and a fifty-CNY site budget per day',()=>{
  vi.stubEnv('EXPERIENCE_ENABLED','false');vi.stubEnv('EXPERIENCE_DAILY_BUDGET_CNY','');
  vi.stubEnv('EXPERIENCE_DAILY_REQUEST_LIMIT','');vi.stubEnv('EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT','');
  vi.stubEnv('EXPERIENCE_IP_DAILY_REQUEST_LIMIT','');vi.stubEnv('EXPERIENCE_IP_CONCURRENCY','');
  expect(experienceConfig()).toMatchObject({personalDailyRequests:15,dailyRequests:400,ipDailyRequests:0,ipConcurrency:0,dailyBudget:50_000_000});
});

it('keeps fifteen daily calls per browser independent on the same network when network quotas are disabled',async()=>{
  const settings={...config,personalDailyRequests:15,ipDailyRequests:0,ipConcurrency:0};
  for (const uid of ['campus-one','campus-two']) {
    for(let index=0;index<15;index++) {
      const id=`${uid}-${index}`;
      expect(await run('enqueue',uid,{id,target:'mermaid'},settings)).toHaveProperty('state','queued');
      expect(await run('poll',uid,{id},settings)).toHaveProperty('state','ready');
      expect(await run('begin',uid,{id,target:'mermaid'},settings)).toHaveProperty('state','running');
      await run('settle',uid,{id,outcome:'succeeded'},settings);
    }
    expect(await run('enqueue',uid,{id:`${uid}-extra`,target:'mermaid'},settings)).toHaveProperty('error');
  }
  const fresh=await run('status','campus-three',{},settings);
  expect(fresh).toMatchObject({remaining:15,available:true});
  expect(fresh).not.toHaveProperty('networkRemaining');
  expect(await redis.hget('test','networkDaily')).toBeUndefined();
});

it('does not interpret zero network concurrency as blocking all visitors',async()=>{
  const settings={...config,ipDailyRequests:0,ipConcurrency:0};
  for(let i=0;i<3;i++)await run('enqueue',`campus-${i}`,{id:`same-exit-${i}`,target:'mermaid'},settings);
  const results=await Promise.all(Array.from({length:3},(_,i)=>run('poll',`campus-${i}`,{id:`same-exit-${i}`},settings)));
  expect(results.every(result=>result.state==='ready')).toBe(true);
  expect(await run('begin','campus-0',{id:'same-exit-0',target:'mermaid',ip:'changed-ip'},settings)).toHaveProperty('error');
});

it('accepts disabled network policy and rejects invalid negative or fractional values',()=>{
  vi.stubEnv('EXPERIENCE_IP_DAILY_REQUEST_LIMIT','0');vi.stubEnv('EXPERIENCE_IP_CONCURRENCY','0');
  expect(experienceConfig()).toMatchObject({ipDailyRequests:0,ipConcurrency:0});
  for (const name of ['EXPERIENCE_IP_DAILY_REQUEST_LIMIT','EXPERIENCE_IP_CONCURRENCY']) {
    for (const value of ['-1','0.5','NaN','10001']) {
      vi.stubEnv(name,value);expect(()=>experienceConfig()).toThrow('配置无效');
    }
    vi.stubEnv(name,'0');
  }
});

it('settles successful text usage once against actual reported tokens',async()=>{
  await run('enqueue','u',{id:'metered',target:'mermaid'});await run('poll','u',{id:'metered'});
  await run('begin','u',{id:'metered',target:'mermaid'});await run('attempt','u',{id:'metered'});
  await run('usage','u',{id:'metered',promptTokens:1000,completionTokens:500});
  await run('usage','u',{id:'metered',promptTokens:1500,completionTokens:1000});
  await run('usage','u',{id:'metered',promptTokens:1500,completionTokens:1000});
  await run('settle','u',{id:'metered',outcome:'succeeded'});await run('settle','u',{id:'metered',outcome:'succeeded'});
  expect(Number(await redis.hget('test','spent:a'))).toBe(3900);
  expect(Number(await redis.hget('test','stats:prompt_tokens'))).toBe(1500);
  expect(Number(await redis.hget('test','stats:completion_tokens'))).toBe(1000);
});

it('reserves each retry and keeps the reserve when usage is missing or inconsistent',async()=>{
  await run('enqueue','u',{id:'retry',target:'mermaid'});await run('poll','u',{id:'retry'});
  await run('begin','u',{id:'retry',target:'mermaid'});await run('attempt','u',{id:'retry'});
  await run('usage','u',{id:'retry',promptTokens:1500,completionTokens:1000});
  await run('attempt','u',{id:'retry'});await run('settle','u',{id:'retry',outcome:'succeeded'});
  expect(Number(await redis.hget('test','spent:a'))).toBe(CALL_COST_MICRO+3900);
  await run('enqueue','v',{id:'inconsistent',target:'mermaid'});await run('poll','v',{id:'inconsistent'});
  await run('begin','v',{id:'inconsistent',target:'mermaid'});await run('attempt','v',{id:'inconsistent'});
  await run('usage','v',{id:'inconsistent',promptTokens:1500,completionTokens:1000});
  await run('usage','v',{id:'inconsistent',promptTokens:1000,completionTokens:500});
  await run('settle','v',{id:'inconsistent',outcome:'succeeded'});
  expect(Number(await redis.hget('test','spent:a'))).toBe(2*CALL_COST_MICRO+3900);
});

it('keeps reservations for failed calls and vision inputs even when usage is reported',async()=>{
  for(const [id,target,outcome] of [['failed','mermaid','failed'],['image','image','succeeded']]){
    await run('enqueue',id,{id,target});await run('poll',id,{id});await run('begin',id,{id,target});
    await run('attempt',id,{id});await run('usage',id,{id,promptTokens:1000,completionTokens:100});
    await run('settle',id,{id,outcome});
  }
  expect(Number(await redis.hget('test','spent:a'))).toBe(CALL_COST_MICRO+IMAGE_CALL_COST_MICRO);
});

it('keeps the network allowance when cookies are cleared and resets it only on the next day',async()=>{
  const settings={...config,ipDailyRequests:2,ipConcurrency:2,accounts:config.accounts.map(account=>({...account,expiresAt:Date.now()+3*86400_000}))};
  for(const uid of ['cookie-one','cookie-two']){
    await run('enqueue',uid,{id:uid,target:'mermaid'},settings);await run('poll',uid,{id:uid},settings);
    expect(await run('begin',uid,{id:uid,target:'mermaid'},settings)).toHaveProperty('state','running');
    await run('settle',uid,{id:uid,outcome:'succeeded'},settings);
  }
  expect(await run('enqueue','fresh-cookie',{id:'third',target:'mermaid'},settings)).toHaveProperty('error');
  expect(await run('status','fresh-cookie',{},settings)).toMatchObject({remaining:10,networkRemaining:0,available:false});
  expect(await run('enqueue','other-network',{id:'other',target:'mermaid',ip:'other-ip'},settings)).toHaveProperty('state','queued');
  vi.useFakeTimers();vi.setSystemTime(Date.now()+86400_000);
  expect(await run('status','fresh-cookie',{},settings)).toMatchObject({networkRemaining:2,available:true});
});

it('atomically caps ready/running network tasks even when multiple browser identities submit together',async()=>{
  const settings={...config,ipDailyRequests:60,ipConcurrency:2};
  for(let i=0;i<6;i++)await run('enqueue',`cookie-${i}`,{id:`network-${i}`,target:'mermaid'},settings);
  const states=await Promise.all(Array.from({length:6},(_,i)=>run('poll',`cookie-${i}`,{id:`network-${i}`},settings)));
  expect(states.filter(value=>value.state==='ready')).toHaveLength(2);
  expect(await run('begin','cookie-0',{id:'network-0',target:'mermaid',ip:'changed-network'},settings)).toHaveProperty('error');
});

it('shares a provider concurrency limit when two future keys belong to one account',async()=>{
  const settings={...config,accounts:config.accounts.map(account=>({...account,accountGroup:'same-provider-account'})),globalConcurrency:2};
  for(let i=0;i<4;i++)await run('enqueue',`u${i}`,{id:`group-${i}`,target:'mermaid'},settings);
  const states=await Promise.all(Array.from({length:4},(_,i)=>run('poll',`u${i}`,{id:`group-${i}`},settings)));
  expect(states.filter(value=>value.state==='ready')).toHaveLength(2);
});

it('lets other networks use free account slots when an earlier queue is blocked by a network limit',async()=>{
  vi.useFakeTimers();const settings={...config,ipDailyRequests:60,ipConcurrency:2};
  for(let i=0;i<4;i++){
    await run('enqueue',`same-${i}`,{id:`same-${i}`,target:'mermaid'},settings);
    if(i<2)expect(await run('poll',`same-${i}`,{id:`same-${i}`},settings)).toHaveProperty('state','ready');
    vi.advanceTimersByTime(1);
  }
  await run('enqueue','different',{id:'different',target:'mermaid',ip:'other-ip'},settings);
  expect(await run('poll','different',{id:'different',ip:'other-ip'},settings)).toHaveProperty('state','ready');
});

it('holds an in-flight slot beyond the actual shared timeout instead of reclaiming it at four minutes',async()=>{
  const now=Date.now();vi.useFakeTimers();vi.setSystemTime(now);
  const settings={...config,requestTimeoutMs:300000};
  await run('enqueue','u',{id:'long',target:'mermaid'},settings);await run('poll','u',{id:'long'},settings);
  await run('begin','u',{id:'long',target:'mermaid'},settings);
  vi.setSystemTime(now+250000);expect(await run('inspect','operator',{},settings)).toHaveProperty('running',1);
  vi.setSystemTime(now+316000);expect(await run('inspect','operator',{},settings)).toHaveProperty('running',0);
  expect(await run('attempt','u',{id:'long'},settings)).toHaveProperty('error');
});

it('carries legacy reservations into the first monthly budget and resets at Beijing month boundary',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-31T15:59:59Z'));
  const account={...config.accounts[0],budget:CALL_COST_MICRO,expiresAt:Date.parse('2027-06-01')};
  const legacy={...config,accounts:[account]};
  await run('enqueue','u',{id:'legacy',target:'mermaid'},legacy);await run('poll','u',{id:'legacy'},legacy);
  await run('begin','u',{id:'legacy',target:'mermaid'},legacy);await run('attempt','u',{id:'legacy'},legacy);
  await run('settle','u',{id:'legacy',outcome:'succeeded'},legacy);
  const monthly={...legacy,accounts:[{...account,budgetPeriod:'monthly'}]};
  expect(await run('status','another',{},monthly)).toHaveProperty('available',false);
  expect(Number(await redis.hget('test','spent:a:2026-10'))).toBe(CALL_COST_MICRO);
  vi.setSystemTime(new Date('2026-10-31T16:00:00Z'));
  expect(await run('status','another',{},monthly)).toHaveProperty('available',true);
  await run('enqueue','another',{id:'next-month',target:'mermaid'},monthly);await run('poll','another',{id:'next-month'},monthly);
  expect(await run('begin','another',{id:'next-month',target:'mermaid'},monthly)).toHaveProperty('state','running');
  expect(Number(await redis.hget('test','spent:a:2026-11'))).toBe(CALL_COST_MICRO);
});
it('gives each browser ten dispatches without multiplying the global ceiling',async()=>{
  for (let index=0;index<10;index++) {
    const id=`personal-${index}`;
    expect(await run('enqueue','browser-a',{id,target:'mermaid'})).toMatchObject({state:'queued'});
    await run('poll','browser-a',{id});
    expect(await run('begin','browser-a',{id,target:'mermaid'})).toMatchObject({state:'running',remaining:9-index});
    await run('settle','browser-a',{id,outcome:'succeeded'});
  }
  expect(await run('enqueue','browser-a',{id:'eleventh',target:'mermaid'})).toHaveProperty('error');
  expect(await run('status','browser-a')).toMatchObject({available:false,remaining:0,globalRemaining:190});
  expect(await run('status','browser-b')).toMatchObject({available:true,remaining:10,globalRemaining:190});
  await run('enqueue','browser-b',{id:'other-browser',target:'image'});
  await run('poll','browser-b',{id:'other-browser'});
  expect(await run('begin','browser-b',{id:'other-browser',target:'image'}))
    .toMatchObject({state:'running',remaining:9,globalRemaining:189});
});
it('enforces per-account and global concurrency, one task per credential and dispatch idempotency',async()=>{
  for (let i=0;i<6;i++) await run('enqueue',`u${i}`,{id:`t${i}`,target:'excalidraw'});
  const polls=await Promise.all(Array.from({length:6},(_,i)=>run('poll',`u${i}`,{id:`t${i}`})));
  expect(polls.filter(result=>result.state==='ready')).toHaveLength(4);
  expect(await run('enqueue','u0',{id:'other',target:'mermaid'})).toHaveProperty('error');
  expect(await run('begin','u0',{id:'t0',target:'excalidraw'})).toMatchObject({state:'running',remaining:9});
  expect(await run('begin','u0',{id:'t0',target:'excalidraw'})).toHaveProperty('error');
  await run('settle','u0',{id:'t0',outcome:'succeeded'});
  expect(await run('poll','u4',{id:'t4'})).toHaveProperty('state','ready');
});
it('does not charge a queue cancellation; dispatched failures refund personal quota while retaining provider cost',async()=>{
  await run('enqueue','u',{id:'cancel',target:'mermaid'});
  expect(await run('cancel','u',{id:'cancel'})).toMatchObject({remaining:10});
  await run('enqueue','u',{id:'fail',target:'mermaid'});await run('poll','u',{id:'fail'});
  await run('begin','u',{id:'fail',target:'mermaid'});
  await run('attempt','u',{id:'fail'});
  expect(await run('settle','u',{id:'fail',outcome:'failed'})).toMatchObject({remaining:10});
  expect(await run('settle','u',{id:'fail',outcome:'failed'})).toMatchObject({remaining:10});
  expect(Number(await redis.hget('test','spent:a'))).toBe(CALL_COST_MICRO);
  expect(Number(await redis.hget('test','stats:failed'))).toBe(1);
});
it('admits eight concurrent dispatches across two accounts, then queues without oversubscription',async()=>{
  const settings={...config,accountConcurrency:4,globalConcurrency:8};
  for(let i=0;i<20;i++) await run('enqueue',`v${i}`,{id:`eight-${i}`,target:'mermaid'},settings);
  const polled=await Promise.all(Array.from({length:20},(_,i)=>run('poll',`v${i}`,{id:`eight-${i}`},settings)));
  expect(polled.filter(value=>value.state==='ready')).toHaveLength(8);
  for(let i=0;i<8;i++) expect(await run('begin',`v${i}`,{id:`eight-${i}`,target:'mermaid'},settings)).toHaveProperty('state','running');
  expect(await run('inspect','operator',{},settings)).toMatchObject({running:8,queued:12});
  await run('settle','v0',{id:'eight-0',outcome:'succeeded'},settings);
  expect(await run('poll','v8',{id:'eight-8'},settings)).toHaveProperty('state','ready');
  expect(await run('poll','v10',{id:'eight-10'},settings)).toHaveProperty('state','queued');
});
it('skips insufficient accounts and blocks expired accounts without resetting cumulative spend',async()=>{
  const settings={...config,accounts:[{...config.accounts[0],budget:1},{...config.accounts[1],budget:CALL_COST_MICRO}]};
  await run('enqueue','a',{id:'only',target:'mermaid'},settings);await run('poll','a',{id:'only'},settings);
  expect(await run('begin','a',{id:'only',target:'mermaid'},settings)).toMatchObject({account:'b',state:'running'});
  expect(await run('enqueue','b',{id:'blocked',target:'mermaid'},settings)).toHaveProperty('error');
  expect(Number(await redis.hget('test','spent:b'))).toBe(CALL_COST_MICRO);
  await redis.flushall();
  const expired={...config,accounts:config.accounts.map(account=>({...account,expiresAt:Date.now()-1}))};
  expect(await run('status','c',{},expired)).toMatchObject({available:false});
  expect(await run('enqueue','c',{id:'expired',target:'mermaid'},expired)).toHaveProperty('error');
});
it('expires queued tasks without charging and reclaims an abandoned slot without releasing spent money',async()=>{
  const start=Date.parse('2026-11-21T04:00:00Z');vi.useFakeTimers();vi.setSystemTime(start);
  await run('enqueue','u',{id:'old',target:'mermaid'});
  vi.setSystemTime(start+61_000);
  expect(await run('poll','u',{id:'old'})).toMatchObject({state:'expired',remaining:10});
  await run('enqueue','u',{id:'live',target:'mermaid'});await run('poll','u',{id:'live'});await run('begin','u',{id:'live',target:'mermaid'});
  vi.setSystemTime(start+317_000);
  expect(await run('inspect')).toMatchObject({running:0,remaining:9});
  expect(Number(await redis.hget('test','stats:abandoned'))).toBe(1);
  expect(Number(await redis.hget('test','spent:a'))).toBe(CALL_COST_MICRO);
});
it('stops before dispatch at the daily budget and rejects forged credentials/foreign tasks',async()=>{
  await run('enqueue','u',{id:'x',target:'mermaid'});await run('poll','u',{id:'x'});
  expect(await run('begin','u',{id:'x',target:'mermaid'},{...config,dailyBudget:1})).toHaveProperty('error');
  expect(await run('poll','foreign',{id:'x'})).toHaveProperty('error');
  expect(await run('status')).toHaveProperty('remaining',10);
  vi.stubEnv('EXPERIENCE_COOKIE_SECRET','test-secret-longer-than-thirty-two-characters');
  const request=new Request('https://example.com'), visitor=newVisitor(request);
  expect(visitorId(new Request(request,{headers:{cookie:visitor.cookie.split(';')[0]}}))).toBe(visitor.id);
  expect(visitorId(new Request(request,{headers:{cookie:`autoflow_visitor=${visitor.id}.forged`}}))).toBeUndefined();
});
it('keeps trials closed without verified billing and rejects operator-key destinations outside Alibaba',()=>{
  expect(experienceConfig().enabled).toBe(false);
  vi.stubEnv('EXPERIENCE_ENABLED','true');expect(()=>experienceConfig()).toThrow('计费');
  vi.stubEnv('EXPERIENCE_BILLING_VERIFIED','true');
  vi.stubEnv('EXPERIENCE_ACCOUNTS',JSON.stringify([{id:'a',apiKey:'test-key-for-fixture',baseUrl:'https://evil.example/v1',verifiedBudgetCny:100,expiresAt:'2027-01-01T00:00:00.000Z'}]));
  expect(()=>experienceConfig()).toThrow('百炼');
  expect(()=>withExperienceModelPolicy(()=>enforceExperienceInput('x'.repeat(131073)))).toThrow('超过共享模型处理范围');
  expect(enforceExperienceInput('x'.repeat(200000))).toBe(false);
});
it('atomically caps dispatches across browsers and accounts, including failures and duplicate sends',async()=>{
  const limited={...config,dailyRequests:1};
  for (const uid of ['first','second','third','fourth']) {
    await run('enqueue',uid,{id:uid,target:'mermaid'},limited);
    await run('poll',uid,{id:uid},limited);
  }
  const results=await Promise.all(['first','second','third','fourth'].map(uid=>run('begin',uid,{id:uid,target:'mermaid'},limited)));
  expect(results.filter(result=>result.state==='running')).toHaveLength(1);
  await run('settle','first',{id:'first',outcome:'failed'},limited);
  expect(await run('begin','second',{id:'second',target:'mermaid'},limited)).toHaveProperty('error');
  expect(await run('enqueue','new-browser',{id:'fresh',target:'mermaid'},limited)).toHaveProperty('error');
  expect(await run('status','another-browser',{},limited)).toMatchObject({remaining:10,globalRemaining:0,dailyRequests:1,available:false});
  expect(Number(await redis.hget('test','stats:dispatched'))).toBe(1);
});
it('resets personal and global counts at Beijing midnight but never resets the account budget',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-16T15:59:59Z'));
  const limited={...config,dailyRequests:2,personalDailyRequests:1,
    accounts:[{...config.accounts[0],budget:CALL_COST_MICRO,expiresAt:Date.parse('2027-01-01')}]};
  await run('enqueue','u',{id:'today',target:'mermaid'},limited);await run('poll','u',{id:'today'},limited);
  await run('begin','u',{id:'today',target:'mermaid'},limited);await run('attempt','u',{id:'today'},limited);
  await run('settle','u',{id:'today',outcome:'succeeded'},limited);
  expect(await run('status','u',{},limited)).toMatchObject({dailyRequests:1,personalDailyRequests:1,remaining:0,globalRemaining:1});
  vi.setSystemTime(new Date('2026-10-16T16:00:00Z'));
  expect(await run('status','u',{},limited)).toMatchObject({dailyRequests:0,personalDailyRequests:0,remaining:1,globalRemaining:2,available:false});
  expect(await run('enqueue','u',{id:'tomorrow',target:'mermaid'},limited)).toHaveProperty('error');
  expect(Number(await redis.hget('test','spent:a'))).toBe(CALL_COST_MICRO);
});
it('supports an explicit zero daily cap and rejects invalid limits',async()=>{
  expect(await run('enqueue','u',{id:'paused',target:'mermaid'},{...config,dailyRequests:0})).toHaveProperty('error');
  vi.stubEnv('EXPERIENCE_DAILY_REQUEST_LIMIT','0');expect(experienceConfig().dailyRequests).toBe(0);
  vi.stubEnv('EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT','0');expect(experienceConfig().personalDailyRequests).toBe(0);
  expect(await run('enqueue','u',{id:'personal-paused',target:'mermaid'},{...config,personalDailyRequests:0})).toHaveProperty('error');
  vi.stubEnv('EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT','10');
  for (const value of ['-1','1.5','NaN','10001']) {
    vi.stubEnv('EXPERIENCE_DAILY_REQUEST_LIMIT',value);expect(()=>experienceConfig()).toThrow('配置无效');
  }
  vi.stubEnv('EXPERIENCE_DAILY_REQUEST_LIMIT','200');
  vi.stubEnv('EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT','1001');
  expect(()=>experienceConfig()).toThrow('配置无效');
});
it('shares image and text concurrency/counts while reserving the larger image budget',async()=>{
  await run('enqueue','image-user',{id:'image',target:'image'});
  await run('poll','image-user',{id:'image'});
  expect(await run('begin','image-user',{id:'image',target:'mermaid'})).toHaveProperty('error');
  expect(await run('begin','image-user',{id:'image',target:'image'})).toMatchObject({state:'running',remaining:9});
  expect(Number(await redis.hget('test','spent:a'))).toBe(IMAGE_CALL_COST_MICRO);
  await run('enqueue','text-user',{id:'text',target:'mermaid'});await run('poll','text-user',{id:'text'});
  expect(await run('begin','text-user',{id:'text',target:'mermaid'})).toMatchObject({state:'running',remaining:9});
  await run('settle','image-user',{id:'image',outcome:'failed'});
  expect(await run('status')).toMatchObject({remaining:10,globalRemaining:198,dailyRequests:2});
  expect(await run('enqueue','limited',{id:'blocked',target:'image'},{...config,dailyBudget:IMAGE_CALL_COST_MICRO})).toHaveProperty('error');
});
it('settles streamed errors once and never confuses model reasoning with a complete diagram',async()=>{
  const settle=vi.fn().mockResolvedValue(undefined);
  const source=new Response('data: {"type":"reasoning-delta","text":"complete"}\n\ndata: {"type":"error","message":"failed"}\n\n').body!;
  await new Response(meteredStream(source,new AbortController().signal,settle)).text();
  expect(settle).toHaveBeenCalledExactlyOnceWith('failed',{category:'internal_error',stage:'generating'});
});

it('binds a model and account to the lease and settles at the chosen model rate', async () => {
  const id = 'selected-model';
  const model = {id:'qwen-fixture',accountIds:['b'],textCost:800_000,inputRate:4,outputRate:16};
  await run('enqueue','u',{id,target:'mermaid',model});
  expect((await run('enqueue','u',{id,target:'mermaid'})).error).toBeTruthy();
  await run('poll','u',{id});
  expect((await run('begin','u',{id,target:'mermaid'})).error).toBeTruthy();
  expect(await run('begin','u',{id,target:'mermaid',modelId:model.id})).toMatchObject({account:'b',modelId:model.id});
  expect(Number(await redis.hget('test','spent:b'))).toBe(800_000);
  await run('attempt','u',{id});
  await run('usage','u',{id,promptTokens:1000,completionTokens:500});
  await run('settle','u',{id,outcome:'succeeded'});
  expect(Number(await redis.hget('test','spent:b'))).toBe(12_000);
  expect(await redis.hget('test','spent:a')).toBeUndefined();
});

it('reports availability separately when only a cheaper model fits the remaining budget', async () => {
  const models = [{id:'deepseek',textCost:400_000},{id:'cheaper',textCost:150_000,accountIds:['b']}];
  const status = await run('status','u',{}, {...config,dailyBudget:200_000,models} as typeof config);
  expect(status).toMatchObject({available:true,modelAvailability:{deepseek:false,cheaper:true}});
});
