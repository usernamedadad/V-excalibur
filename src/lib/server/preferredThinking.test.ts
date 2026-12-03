import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { callLLMStream } from './aiService';
const config={apiKey:'fixture',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen3.8-max',maxTokens:16000};
beforeEach(()=>vi.stubEnv('LLM_MAX_TOKENS','16000'));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('enables supported thinking without imposing an intensity or reducing output',async()=>{
  let payload:any;
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{payload=JSON.parse(init.body);return new Response('data: [DONE]\n\n');}));
  await(await callLLMStream([],config,{reasoningEffort:'on',maxTokens:16000})).cancel();
  expect(payload).toMatchObject({enable_thinking:true,max_tokens:16000});
  expect(payload.reasoning_effort).toBeUndefined();
  expect(payload.thinking_budget).toBeUndefined();
});
it('falls back to provider-default effort only after rejecting an explicitly requested low level',async()=>{
  const posts:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{
    const p=JSON.parse(init.body);posts.push(p);
    return 'reasoning_effort' in p?Response.json({error:{param:'reasoning_effort',message:'Unsupported parameter: reasoning_effort'}},{status:400}):new Response('data: [DONE]\n\n');
  }));
  const input={...config,baseUrl:'https://api.openai.com/v1',modelId:'gpt-6-luna',apiKey:'reject-low-fixture'};
  await(await callLLMStream([],input,{reasoningEffort:'low',maxTokens:16000})).cancel();
  await(await callLLMStream([],input,{reasoningEffort:'low',maxTokens:16000})).cancel();
  expect(posts.map(p=>p.reasoning_effort)).toEqual(['low',undefined,undefined]);
  expect(posts.every(p=>p.max_completion_tokens===16000&&p.enable_thinking===undefined)).toBe(true);
});
it.each([401,403,429,503])('never retries an authorization/availability failure as unsupported effort (%s)',async status=>{
  const fetch=vi.fn(async()=>new Response('Unsupported parameter: reasoning_effort',{status}));vi.stubGlobal('fetch',fetch);
  await expect(callLLMStream([],{...config,apiKey:`preferred-error-${status}`},{reasoningEffort:'on'})).rejects.toThrow(`HTTP ${status}`);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('delegates intensity to the provider instead of inventing a medium tier when low is rejected',async()=>{
  const posts:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{
    const p=JSON.parse(init.body);posts.push(p);
    return p.reasoning_effort==='low'?Response.json({error:{param:'reasoning_effort',message:'Invalid value reasoning_effort: allowed values high, xhigh'}},{status:422}):new Response('data: [DONE]\n\n');
  }));
  await(await callLLMStream([],{...config,baseUrl:'https://api.openai.com/v1',modelId:'gpt-6-luna',apiKey:'unsupported-low-fixture'},{reasoningEffort:'low'})).cancel();
  expect(posts.map(p=>p.reasoning_effort)).toEqual(['low',undefined]);
});

it('keeps defaults for an arbitrary user model instead of guessing low effort',async()=>{
  const posts:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{posts.push(JSON.parse(init.body));return new Response('data: [DONE]\n\n');}));
  await(await callLLMStream([],{...config,baseUrl:'https://user-provider.example/v1',modelId:'user-model-with-no-family-hint'},
    {reasoningEffort:'on',maxTokens:16000})).cancel();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({model:'user-model-with-no-family-hint',max_tokens:16000});
  expect(posts[0].reasoning_effort).toBeUndefined();
});
it('removes rejected DeepSeek low effort instead of sending the same request again', async () => {
  const posts:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{
    const payload=JSON.parse(init.body);posts.push(payload);
    return payload.reasoning_effort==='low' ? Response.json({error:{param:'reasoning_effort',message:'Invalid value reasoning_effort: allowed values high, max'}},{status:422})
      : new Response('data: [DONE]\n\n');
  }));
  await(await callLLMStream([],{...config,baseUrl:'https://api.deepseek.com/v1',modelId:'deepseek-v4-pro'},
    {reasoningEffort:'low',maxTokens:16000})).cancel();
  expect(posts.map(p=>p.reasoning_effort)).toEqual(['low',undefined]);
  expect(posts.every(p=>p.thinking.type==='enabled'&&p.max_tokens===16000)).toBe(true);
});
