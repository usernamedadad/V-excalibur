import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LuaLedgerHarness } from '@/test/luaLedgerHarness';
import { ledgerScript } from './ledgerScript';
import { openRouterFreeModel } from './openRouter';

let redis:LuaLedgerHarness;
const model=openRouterFreeModel();
const config={enabled:true,dailyRequests:400,personalDailyRequests:15,accountConcurrency:4,globalConcurrency:4,
  cost:0,imageCost:0,dailyBudget:0,models:[model],accounts:[{id:'openrouter',budget:0,
    expiresAt:Date.parse('2099-01-01'),accountGroup:'openrouter-free',dailyCallLimit:50,minuteCallLimit:20}]};
const run=async(op:string,uid='user',args:Record<string,unknown>={})=>JSON.parse(await redis.eval(
  ledgerScript,1,'test',JSON.stringify({op,uid,ip:'ip',config,...args})));
async function begin(id:string,uid='user',selected=model){
  expect(await run('enqueue',uid,{id,target:'excalidraw',model:selected})).toHaveProperty('state','queued');
  expect(await run('poll',uid,{id})).toHaveProperty('state','ready');
  expect(await run('begin',uid,{id,target:'excalidraw',modelId:selected.id})).toHaveProperty('state','running');
}
beforeEach(()=>{redis=new LuaLedgerHarness();vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-02T04:00:00Z'));});
afterEach(()=>{redis.close();vi.useRealTimers();});

it('counts every attempt including retries, across browsers and models, without money',async()=>{
  await begin('first');
  expect((await run('status')).available).toBe(true);
  const field=`provider-calls:${Math.floor(Date.now()/86400000)}:openrouter-free`;
  expect(await redis.hget('test',field)).toBeUndefined();
  await run('attempt','user',{id:'first'});await run('attempt','user',{id:'first'});
  await run('settle','user',{id:'first',outcome:'failed'});
  await begin('second','other',{...model,id:'second-free-model'});
  await run('attempt','other',{id:'second'});
  expect(Number(await redis.hget('test',field))).toBe(3);
  expect(Number(await redis.hget('test','spent:openrouter'))).toBe(0);
});

it('enforces a rolling minute ceiling and never charges denied calls',async()=>{
  await begin('busy');
  for(let i=0;i<20;i++)expect(await run('attempt','user',{id:'busy'})).toHaveProperty('state','running');
  vi.advanceTimersByTime(59000);
  expect(await run('attempt','user',{id:'busy'})).toHaveProperty('error');
  vi.advanceTimersByTime(1001);
  expect(await run('attempt','user',{id:'busy'})).toHaveProperty('state','running');
  const field=`provider-calls:${Math.floor(Date.now()/86400000)}:openrouter-free`;
  expect(Number(await redis.hget('test',field))).toBe(21);
});

it('atomically stops at fifty provider calls and advertises exhausted models',async()=>{
  await begin('cap');
  for(let batch=0;batch<2;batch++){
    for(let i=0;i<20;i++)await run('attempt','user',{id:'cap'});
    vi.advanceTimersByTime(60001);
  }
  const results=await Promise.all(Array.from({length:15},()=>run('attempt','user',{id:'cap'})));
  expect(results.filter(value=>!value.error)).toHaveLength(10);
  expect(await run('status','new-browser')).toMatchObject({available:false,modelAvailability:{[model.id]:false}});
  await run('settle','user',{id:'cap',outcome:'succeeded'});
  expect(await run('enqueue','new-browser',{id:'denied',target:'excalidraw',model})).toHaveProperty('error');
});

it('resets provider calls at UTC midnight, independently of Beijing visitor quotas',async()=>{
  vi.setSystemTime(new Date('2026-12-02T15:59:59Z'));
  await begin('midnight');await run('attempt','user',{id:'midnight'});
  await run('settle','user',{id:'midnight',outcome:'failed'});
  const field=`provider-calls:${Math.floor(Date.now()/86400000)}:openrouter-free`;
  vi.advanceTimersByTime(1000);
  expect(await run('status')).toMatchObject({personalDailyRequests:0});
  expect(Number(await redis.hget('test',field))).toBe(1);
  vi.setSystemTime(new Date('2026-12-03T00:00:00Z'));
  await begin('utc-day');await run('attempt','user',{id:'utc-day'});
  expect(Number(await redis.hget('test',`provider-calls:${Math.floor(Date.now()/86400000)}:openrouter-free`))).toBe(1);
});

it('does not consume provider quota when a cross-day retry is rejected locally',async()=>{
  vi.setSystemTime(new Date('2026-12-02T15:59:59Z'));
  await begin('late');await run('attempt','user',{id:'late'});
  const field=`provider-calls:${Math.floor(Date.now()/86400000)}:openrouter-free`;
  const minute=await redis.hget('test','provider-minute:openrouter-free');
  vi.advanceTimersByTime(1000);
  expect(await run('attempt','user',{id:'late'})).toHaveProperty('error');
  expect(Number(await redis.hget('test',field))).toBe(1);
  expect(await redis.hget('test','provider-minute:openrouter-free')).toBe(minute);
});

it('keeps free calls available after paid calls spent money earlier in the same day',async()=>{
  const paid={...model,id:'paid-fixture',textCost:100,inputRate:1,outputRate:1};
  const paidConfig={...config,dailyBudget:1000,accounts:[{...config.accounts[0],budget:1000}]};
  const paidRun=async(op:string,args:Record<string,unknown>)=>JSON.parse(await redis.eval(ledgerScript,1,'test',
    JSON.stringify({op,uid:'earlier-user',ip:'ip',config:paidConfig,...args})));
  await paidRun('enqueue',{id:'earlier',target:'mermaid',model:paid});
  await paidRun('poll',{id:'earlier'});
  await paidRun('begin',{id:'earlier',target:'mermaid',modelId:paid.id});
  await paidRun('attempt',{id:'earlier'});
  await paidRun('settle',{id:'earlier',outcome:'failed'});
  expect(await run('status','fresh')).toMatchObject({available:true});
  await begin('free-after-paid','fresh');
  expect(await run('attempt','fresh',{id:'free-after-paid'})).toHaveProperty('state','running');
  expect(await run('attempt','fresh',{id:'free-after-paid'})).toHaveProperty('state','running');
});

it('refunds a free task when another task takes the last minute slot before its first call',async()=>{
  await begin('first','one');await begin('second','two');
  for(let i=0;i<20;i++)await run('attempt','one',{id:'first'});
  expect(await run('attempt','two',{id:'second'})).toHaveProperty('error');
  expect(await run('settle','two',{id:'second',outcome:'failed'})).toMatchObject({remaining:15,dailyRequests:1});
  expect(await run('settle','two',{id:'second',outcome:'failed'})).toHaveProperty('dailyRequests',1);
});
