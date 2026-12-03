import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { ledgerScript } from './ledgerScript';
import { redisCommand } from './redis';
import { openRouterFreeModel } from './openRouter';

/** A separate test key, synthetic budget, no Alibaba call or production ledger mutation. */
it.skipIf(process.env.RUN_EXPERIENCE_REDIS_VALIDATION!=='1')('runs concurrent anonymous leases and personal/global daily caps on real Redis',async()=>{
  const key=`autoflow:experience:validation:${randomUUID()}`;
  const config={enabled:true,accountConcurrency:4,globalConcurrency:4,cost:400000,imageCost:2_200_000,dailyRequests:1,personalDailyRequests:1,dailyBudget:10_000_000,
    accounts:[{id:'test',budget:100_000_000,expiresAt:Date.now()+3600_000}]};
  const run=async(op:string,uid:string,args:Record<string,unknown>={})=>JSON.parse(await redisCommand<string>(['EVAL',ledgerScript,1,key,JSON.stringify({op,uid,ip:'test',config,...args})]));
  try {
    expect(await redisCommand(['HGETALL',key])).toEqual([]);
    const values=await Promise.all(Array.from({length:20},()=>run('status','same')));
    expect(values.every(value=>value.remaining===1 && value.dailyRequests===0)).toBe(true);
    await run('enqueue','same',{id:'task',target:'mermaid'});await run('poll','same',{id:'task'});
    const dispatches=await Promise.all(Array.from({length:10},()=>run('begin','same',{id:'task',target:'mermaid'})));
    expect(dispatches.filter(value=>value.state==='running')).toHaveLength(1);
    await run('settle','same',{id:'task',outcome:'failed'});
    expect(await run('status','same')).toMatchObject({remaining:0,dailyRequests:1});
    const fields=await redisCommand<string[]>(['HGETALL',key]);
    expect(Array.isArray(fields)).toBe(true);expect(fields).toContain('stats:dispatched');
    expect(await run('enqueue','another-browser',{id:'second',target:'mermaid'})).toHaveProperty('error');
  } finally {await redisCommand(['DEL',key]);}
},30000);

it.skipIf(process.env.RUN_EXPERIENCE_REDIS_VALIDATION!=='1')('preserves zero-cost image leases and atomic provider limits through the SDK',async()=>{
  const key=`autoflow:experience:validation:${randomUUID()}`,model=openRouterFreeModel();
  const config={enabled:true,accountConcurrency:2,globalConcurrency:2,cost:0,imageCost:0,
    dailyRequests:50,personalDailyRequests:15,dailyBudget:0,models:[model],accounts:[{
      id:'openrouter',budget:0,expiresAt:Date.now()+3600_000,accountGroup:'isolated-test',dailyCallLimit:3,minuteCallLimit:20,
    }]};
  const run=async(op:string,args:Record<string,unknown>={})=>JSON.parse(await redisCommand<string>([
    'EVAL',ledgerScript,1,key,JSON.stringify({op,uid:'test-browser',config,...args}),
  ]));
  try {
    expect(await run('status')).toMatchObject({available:true,remaining:15});
    await run('enqueue',{id:'free-task',target:'image',model});
    await run('poll',{id:'free-task'});
    expect(await run('begin',{id:'free-task',target:'image',modelId:model.id})).toHaveProperty('state','running');
    const attempts=await Promise.all(Array.from({length:5},()=>run('attempt',{id:'free-task'})));
    expect(attempts.filter(value=>!value.error)).toHaveLength(3);
    expect(await run('status')).toMatchObject({available:false,remaining:14});
    await run('settle',{id:'free-task',outcome:'succeeded'});
  } finally {await redisCommand(['DEL',key]);}
},30000);
