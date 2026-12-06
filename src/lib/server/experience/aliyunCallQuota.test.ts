import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {LuaLedgerHarness} from '@/test/luaLedgerHarness';
import {experienceConfig} from './config';
import {ledgerScript} from './ledgerScript';
let redis:LuaLedgerHarness;
beforeEach(()=>{
  redis=new LuaLedgerHarness();vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-06T04:00:00Z'));
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_API_KEY','fixture-openrouter');vi.stubEnv('ALIYUN_SHARED_ENABLED','true');
  vi.stubEnv('ALIYUN_SHARED_API_KEY','fixture-aliyun');vi.stubEnv('ALIYUN_SHARED_BASE_URL','https://dashscope.aliyuncs.com/compatible-mode/v1');
  vi.stubEnv('ALIYUN_SHARED_DAILY_CALL_LIMIT','200');vi.stubEnv('ALIYUN_SHARED_TOTAL_CALL_LIMIT','1500');
});
afterEach(()=>{redis.close();vi.useRealTimers();vi.unstubAllEnvs();});
const run=async(op:string,uid='user',args:Record<string,unknown>={})=>JSON.parse(await redis.eval(ledgerScript,1,'test',
  JSON.stringify({op,uid,ip:'ip',config:experienceConfig(),...args})));
const set=async(field:string,value:unknown)=>redis.eval("redis.call('HSET',KEYS[1],ARGV[1],ARGV[2]);return '{}'",1,'test',field,JSON.stringify(value));
const day=()=>Math.floor((Date.now()+28800000)/86400000);
const daily=()=>`provider-calls:${day()}:aliyun-shared`;
async function begin(id:string,uid='user'){
  const model=experienceConfig().models[0];
  expect(await run('enqueue',uid,{id,target:'excalidraw',model})).toHaveProperty('state','queued');
  expect(await run('poll',uid,{id})).toHaveProperty('state','ready');
  expect(await run('begin',uid,{id,target:'excalidraw',modelId:model.id,meteringVersion:2})).toHaveProperty('state','running');
}
it.each(['daily','total'])('atomically enforces the %s call limit across repairs, failures and browser identities',async cap=>{
  await begin('one','one');await begin('two','two');
  const field=cap==='daily'?daily():'provider-total:aliyun-shared',limit=cap==='daily'?200:1500;
  await set(field,limit-1);
  const results=await Promise.all(['one','two'].map(id=>run('attempt',id,{id})));
  expect(results.filter(value=>!value.error)).toHaveLength(1);expect(Number(await redis.hget('test',field))).toBe(limit);
  expect(await run('attempt','one',{id:'one'})).toHaveProperty('error');
  const status=await run('status','fresh');expect(status.modelAvailability['qwen3.8-flash']).toBe(false);
  expect(status.available).toBe(true);
  const result=await run('enqueue','fresh',{id:'blocked',target:'excalidraw',model:experienceConfig().models[0]});
  expect(result.error).toContain(cap==='daily'?'今日调用次数':'累计调用次数');
  await run('settle','one',{id:'one',outcome:'failed'});expect(Number(await redis.hget('test',field))).toBe(limit);
});
it('ignores old monetary reservations, records usage, and counts internal calls without another personal drawing',async()=>{
  await set('spent:aliyun-shared',999999999);await set(`daily:${day()}`,999999999);
  await begin('calls');await run('attempt','user',{id:'calls'});await run('attempt','user',{id:'calls'});
  await run('usage','user',{id:'calls',attempt:2,complete:true,promptTokens:1000,completionTokens:100});
  await run('settle','user',{id:'calls',outcome:'failed'});
  expect(Number(await redis.hget('test',daily()))).toBe(2);
  expect(Number(await redis.hget('test','spent:aliyun-shared'))).toBe(999999999);
  expect((await run('status')).personalDailyRequests).toBe(1);
});
it('migrates retained historical attempts once and preserves the lifetime count across key rotation and midnight',async()=>{
  await set('t:old-today',{account:'aliyun-shared',attempts:7,billingDay:String(day()),state:'failed'});
  await set('t:old-yesterday',{account:'aliyun-shared',attempts:9,billingDay:String(day()-1),state:'succeeded'});
  await set('t:other',{account:'openrouter',attempts:50,billingDay:String(day()),state:'failed'});
  await run('status');expect(Number(await redis.hget('test',daily()))).toBe(7);
  expect(Number(await redis.hget('test','provider-total:aliyun-shared'))).toBe(16);
  vi.stubEnv('ALIYUN_SHARED_API_KEY','rotated-fixture-key');await run('status');
  expect(Number(await redis.hget('test','provider-total:aliyun-shared'))).toBe(16);
  vi.setSystemTime(new Date('2026-12-06T15:59:59Z'));await begin('midnight');await run('attempt','user',{id:'midnight'});
  vi.advanceTimersByTime(2000);expect(await run('attempt','user',{id:'midnight'})).toHaveProperty('attempt',2);
  expect(Number(await redis.hget('test',daily()))).toBe(1);
  expect(Number(await redis.hget('test','provider-total:aliyun-shared'))).toBe(18);
});
it('converts old queued monetary tasks to the call policy at begin',async()=>{
  const model=experienceConfig().models[0];
  await run('enqueue','user',{id:'queued',target:'excalidraw',model});await run('poll','user',{id:'queued'});
  const task=JSON.parse((await redis.hget('test','t:queued'))!);await set('t:queued',{...task,cost:1000000});
  expect(await run('begin','user',{id:'queued',target:'excalidraw',modelId:model.id})).toHaveProperty('state','running');
  expect(JSON.parse((await redis.hget('test','t:queued'))!).cost).toBe(0);
  expect(await run('attempt','user',{id:'queued'})).toHaveProperty('attempt',1);
});
