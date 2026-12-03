import { expect, it, vi, afterEach } from 'vitest';
import { normalizeOpenRouterStream } from './openRouterStream';
import { readSse } from '@/lib/excalidraw/native/sse';
import { callLLMStream, callLLMText } from './aiService';
import { withExperienceModelPolicy } from './experience/modelPolicy';
import { OPENROUTER_FAST_MODEL, OPENROUTER_FREE_MODEL } from './experience/openRouter';

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

it('normalizes split UTF-8 reasoning while preserving tools, content, usage, errors and DONE',async()=>{
  const values=[{choices:[{delta:{reasoning:'先规划分层'}}]},
    {choices:[{delta:{tool_calls:[{id:'tool-1',function:{name:'search_library',arguments:'{}'}}]}}]},
    {choices:[{delta:{content:'{"note":"中文"}'}}]},
    {choices:[],usage:{prompt_tokens:30,completion_tokens:40}},
    {error:{code:429,message:'provider busy'}},
  ];
  const bytes=new TextEncoder().encode(': OPENROUTER PROCESSING\r\n\r\n'+values.map(value=>'data: '+JSON.stringify(value)+'\r\n\r\n').join('')+'data: [DONE]');
  const source=new ReadableStream<Uint8Array>({start(controller){for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));controller.close();}});
  const results=[];for await(const data of readSse(normalizeOpenRouterStream(source)))results.push(data==='[DONE]'?data:JSON.parse(data));
  expect(results[0].choices[0].delta.reasoning_content).toBe('先规划分层');
  expect(results.slice(1,5)).toEqual(values.slice(1));
  expect(results[5]).toBe('[DONE]');
});

it('uses the server-owned free output ceiling for default thinking without disabling it',async()=>{
  vi.stubEnv('LLM_MAX_TOKENS','64000');
  const send=vi.fn().mockImplementation(async()=>new Response('data: [DONE]\n\n'));
  vi.stubGlobal('fetch',send);
  const config={baseUrl:'https://openrouter.ai/api/v1',apiKey:'fixture',modelId:OPENROUTER_FAST_MODEL,maxTokens:32768};
  const stream=await withExperienceModelPolicy(()=>callLLMStream([] ,config,{
    maxTokens:16000,useProviderOutputLimit:true,reasoningEffort:'default',includeUsage:true,
  }),undefined,false,async()=>{},OPENROUTER_FAST_MODEL);
  await new Response(stream).text();
  const payload=JSON.parse(send.mock.calls[0][1].body);
  expect(payload.max_tokens).toBe(32768);
  expect(payload.stream_options).toEqual({include_usage:true});
  expect(payload).not.toHaveProperty('reasoning');
  expect(payload).not.toHaveProperty('reasoning_effort');
});

it('keeps the paid shared output reserve unchanged and supports bounded non-streaming free output',async()=>{
  vi.stubEnv('LLM_MAX_TOKENS','64000');
  const send=vi.fn().mockImplementation(async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{}'}}]}));
  vi.stubGlobal('fetch',send);
  const config={baseUrl:'https://openrouter.ai/api/v1',apiKey:'fixture',modelId:OPENROUTER_FAST_MODEL,maxTokens:32768};
  await withExperienceModelPolicy(()=>callLLMText([],config,{maxTokens:16000,useProviderOutputLimit:true,transportAttempts:1}),undefined,false,async()=>{},OPENROUTER_FAST_MODEL);
  expect(JSON.parse(send.mock.calls[0][1].body).max_tokens).toBe(32768);
  await withExperienceModelPolicy(()=>callLLMText([],{...config,baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1'},
    {maxTokens:32000,useProviderOutputLimit:true,transportAttempts:1}));
  expect(JSON.parse(send.mock.calls[1][1].body).max_tokens).toBe(16000);
});

it.each(['default','on','none'] as const)('keeps the same bounded free output limit for %s in both transports',async(reasoningEffort)=>{
  const config={baseUrl:'https://openrouter.ai/api/v1',apiKey:'fixture',modelId:OPENROUTER_FREE_MODEL,maxTokens:32768};
  const send=vi.fn().mockImplementation(async(_url,init)=>JSON.parse(init.body).stream
    ?new Response('data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
    :Response.json({choices:[{finish_reason:'stop',message:{content:'{}'}}]}));
  vi.stubGlobal('fetch',send);
  const options={reasoningEffort,useProviderOutputLimit:true,maxTokens:8000,transportAttempts:1};
  const stream=await withExperienceModelPolicy(()=>callLLMStream([],config,options),undefined,false,async()=>{},OPENROUTER_FREE_MODEL);
  await new Response(stream).text();
  await withExperienceModelPolicy(()=>callLLMText([],config,options),undefined,false,async()=>{},OPENROUTER_FREE_MODEL);
  expect(send).toHaveBeenCalledTimes(2);
  for(const [,init] of send.mock.calls){
    const payload=JSON.parse(init.body);
    expect(payload.max_tokens).toBe(32768);
    expect(payload.reasoning).toEqual(reasoningEffort==='default'?undefined:{enabled:reasoningEffort==='on'});
    expect(payload.provider).toMatchObject({allow_fallbacks:false,max_price:{prompt:0,completion:0}});
  }
});
