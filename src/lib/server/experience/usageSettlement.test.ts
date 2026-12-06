import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {LuaLedgerHarness} from '@/test/luaLedgerHarness';
import {ledgerScript} from './ledgerScript';
import {callLLMStream} from '../aiService';
import {withExperienceModelPolicy} from './modelPolicy';
let redis:LuaLedgerHarness;
const config={enabled:true,dailyRequests:100,personalDailyRequests:15,accountConcurrency:2,globalConcurrency:2,
  cost:1000000,imageCost:2000000,dailyBudget:1500000,accounts:[{id:'a',budget:200000000,expiresAt:Date.parse('2099-01-01T00:00:00Z')}]};
const run=async(op:string,args:Record<string,unknown>={})=>JSON.parse(await redis.eval(ledgerScript,1,'test',
  JSON.stringify({op,id:'task',uid:'user',ip:'ip',config,...args})));
beforeEach(()=>{redis=new LuaLedgerHarness();});afterEach(()=>{redis.close();vi.useRealTimers();vi.unstubAllGlobals();});
async function begin(target='mermaid'){
  await run('enqueue',{target});await run('poll');await run('begin',{target,meteringVersion:2});
  expect(await run('attempt')).toMatchObject({attempt:1});
}
it('releases known excess before a second call and retains that settlement when drawing fails',async()=>{
  await begin();await run('usage',{attempt:1,complete:true,promptTokens:1000,completionTokens:100});
  expect(Number(await redis.hget('test','spent:a'))).toBe(1070);
  expect(await run('attempt')).toMatchObject({attempt:2});
  await run('usage',{attempt:2,complete:true,promptTokens:2000,completionTokens:200});
  await run('settle',{outcome:'failed'});await run('settle',{outcome:'failed'});
  expect(Number(await redis.hget('test','spent:a'))).toBe(3210);
});
it('keeps unknown failed calls reserved and ignores duplicate or late receipts for finalized attempts',async()=>{
  await begin();const receipt={attempt:1,complete:true,promptTokens:1000,completionTokens:100};
  await run('usage',receipt);await run('usage',receipt);await run('attempt');
  await run('usage',{...receipt,completionTokens:1});
  await run('usage',{attempt:2,promptTokens:10,completionTokens:1});await run('settle',{outcome:'cancelled'});
  expect(Number(await redis.hget('test','spent:a'))).toBe(1001070);
  expect(Number(await redis.hget('test','stats:prompt_tokens'))).toBe(1010);
});
it('accounts a delayed receipt against its explicit earlier attempt',async()=>{
  config.dailyBudget=4000000;
  try{await begin();await run('attempt');await run('usage',{attempt:1,complete:true,promptTokens:1000,completionTokens:100});
    await run('settle',{outcome:'failed'});expect(Number(await redis.hget('test','spent:a'))).toBe(1001070);
  }finally{config.dailyBudget=1500000;}
});
it('uses the original billing day after midnight and records costs above the reserve',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-06T15:59:59Z'));await begin();
  const day=Math.floor((Date.now()+28800000)/86400000);vi.advanceTimersByTime(2000);
  await run('usage',{attempt:1,complete:true,promptTokens:1000000,completionTokens:1000000});
  await run('settle',{outcome:'failed'});
  expect(Number(await redis.hget('test',`daily:${day}`))).toBe(3500000);
  expect(await redis.hget('test',`daily:${day+1}`)).toBeUndefined();
});
it('never refunds invalid, mismatched or unverified receipts',async()=>{
  await begin();await run('usage',{attempt:1,promptTokens:1000,completionTokens:100});
  await run('usage',{attempt:1,complete:true,promptTokens:10,completionTokens:1});
  await run('usage',{attempt:2,complete:true,promptTokens:1000,completionTokens:100});
  await run('settle',{outcome:'failed'});expect(Number(await redis.hget('test','spent:a'))).toBe(config.cost);
});
it('retains unverified samples even when the new drawing succeeds',async()=>{
  await begin();await run('usage',{promptTokens:1000,completionTokens:100});await run('settle',{outcome:'succeeded'});
  expect(Number(await redis.hget('test','spent:a'))).toBe(config.cost);
});
it('retains image pricing while recording explicitly attributed concurrent receipts once',async()=>{
  config.dailyBudget=6000000;
  try{await begin('image');await run('attempt');
    const receipt={attempt:1,complete:true,promptTokens:1000,completionTokens:100};
    await run('usage',receipt);await run('usage',{attempt:2,complete:true,promptTokens:2000,completionTokens:200});
    await run('settle',{outcome:'succeeded'});expect(Number(await redis.hget('test','spent:a'))).toBe(4000000);
    expect(Number(await redis.hget('test','stats:prompt_tokens'))).toBe(3000);
  }finally{config.dailyBudget=1500000;}
});
it('meters the shared transport through two calls and preserves actual costs after business failure',async()=>{
  await run('enqueue',{target:'mermaid'});await run('poll');await run('begin',{target:'mermaid',meteringVersion:2});
  const frame={choices:[],usage:{prompt_tokens:1000,completion_tokens:100}};
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(`data: ${JSON.stringify(frame)}\n\ndata: [DONE]\n\n`)));
  await withExperienceModelPolicy(async()=>{
    for(let index=0;index<2;index++){
      const body=await callLLMStream([],{apiKey:'fixture',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen3.8-flash',maxTokens:16000});
      await new Response(body).text();
    }
  },(promptTokens,completionTokens,receipt)=>run('usage',{promptTokens,completionTokens,...receipt}).then(()=>{}),false,
    ()=>run('attempt').then(result=>{if(result.error)throw Error(result.error);return result.attempt;}));
  await run('settle',{outcome:'failed'});expect(Number(await redis.hget('test','spent:a'))).toBe(2140);
});
