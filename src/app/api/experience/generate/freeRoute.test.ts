import { afterEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({ledger:vi.fn(),handler:vi.fn()}));
vi.mock('@/lib/redis',()=>({getRedisClient:()=>({set:vi.fn().mockResolvedValue('OK')})}));
vi.mock('@/lib/server/experience/ledger',()=>({experienceLedger:mocks.ledger,ExperienceError:class extends Error{}}));
vi.mock('@/lib/server/experience/identity',()=>({visitorId:()=> 'browser'}));
vi.mock('@/lib/server/experience/requestLimits',()=>({experienceIpHash:()=> 'hashed-network'}));
vi.mock('@/app/api/excalidraw/stream/route',()=>({POST:mocks.handler}));
vi.mock('@/app/api/mermaid/stream/route',()=>({POST:mocks.handler}));
vi.mock('@/app/api/visual/prepare/route',()=>({POST:mocks.handler}));
import { POST } from './route';
import { resolveLlmConfig } from '@/lib/server/requestModelConfig';
import { modelFetch } from '@/lib/server/modelFetch';
import { reserveExperienceAttempt } from '@/lib/server/experience/modelPolicy';
import { OPENROUTER_FREE_MODEL, OPENROUTER_FAST_MODEL } from '@/lib/server/experience/openRouter';
import {callLLMStream} from '@/lib/server/aiService';

afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetAllMocks();});

it.each(['default','on','none'])('forwards validated %s thinking for shared Qwen images', async thinking => {
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_API_KEY','operator-free-fixture');vi.stubEnv('OPENROUTER_DEFAULT_MODEL','');
  vi.stubEnv('ALIYUN_SHARED_ENABLED','true');vi.stubEnv('ALIYUN_SHARED_API_KEY','operator-paid-fixture');
  vi.stubEnv('ALIYUN_SHARED_BASE_URL','https://dashscope.aliyuncs.com/compatible-mode/v1');
  mocks.ledger.mockResolvedValue({account:'aliyun-shared',modelId:'qwen3.8-flash'});
  mocks.handler.mockImplementation(async(req:Request)=>{
    expect(resolveLlmConfig(req).apiKey).toBe('operator-paid-fixture');
    const form=await req.formData();
    expect(form.get('reasoningEffort')).toBe('on');
    expect(await (form.get('file') as File).text()).toBe('image-fixture');
    return Response.json({success:true,data:{kind:'diagram'}});
  });
  const form=new FormData();form.set('file',new File(['image-fixture'],'image.png',{type:'image/png'}));
  form.set('reasoningEffort',thinking==='none'?'on':'none');
  const response=await POST(new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=image&model=qwen3.8-flash&thinking='+thinking,{
    method:'POST',headers:{origin:'https://example.com'},body:form,
  }));
  expect(response.ok).toBe(true);expect(mocks.handler).toHaveBeenCalledOnce();
  expect(mocks.ledger.mock.calls.map(call=>call[0])).toEqual(['begin','settle']);
});

it.each(['default','on','none'])('uses the dedicated Qwen key and bounded output with %s thinking', async thinking => {
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_API_KEY','operator-free-fixture');vi.stubEnv('OPENROUTER_DEFAULT_MODEL','');
  vi.stubEnv('ALIYUN_SHARED_ENABLED','true');vi.stubEnv('ALIYUN_SHARED_API_KEY','operator-paid-fixture');
  vi.stubEnv('ALIYUN_SHARED_BASE_URL','https://dashscope.aliyuncs.com/compatible-mode/v1');
  const send=vi.fn<typeof fetch>(async()=>new Response('data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: [DONE]\n\n'));
  vi.stubGlobal('fetch',send);mocks.ledger.mockResolvedValue({account:'aliyun-shared',modelId:'qwen3.8-flash'});
  mocks.handler.mockImplementation(async(req:Request)=>{
    const config=resolveLlmConfig(req),body=await req.json();
    expect(config.apiKey).toBe('operator-paid-fixture');
    expect(config.maxTokens).toBe(36000);
    expect(body.reasoningEffort).toBe('on');
    return new Response(await callLLMStream([{role:'user',content:'draw a rectangle'}],config,
      {reasoningEffort:body.reasoningEffort,maxTokens:config.maxTokens,includeUsage:true}));
  });
  const response=await POST(new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw&model=qwen3.8-flash&thinking='+thinking,{
    method:'POST',headers:{origin:'https://example.com','content-type':'application/json','x-autoflow-model':'forged'},
    body:JSON.stringify({reasoningEffort:'on',modelId:'unauthorized-model',max_tokens:1000000}),
  }));
  expect(response.ok).toBe(true);expect(await response.text()).not.toContain('operator-paid-fixture');
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
  const payload=JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(payload.model).toBe('qwen3.8-flash');
  expect(payload.max_tokens).toBe(36000);
  expect(payload.enable_thinking).toBe(true);
  expect(payload.reasoning_effort).toBe('low');
  expect(payload).not.toHaveProperty('thinking_budget');
  expect(payload).not.toHaveProperty('provider');
  expect(mocks.ledger.mock.calls.map(call=>call[0])).toEqual(['begin','attempt','settle']);
});

it.each([OPENROUTER_FREE_MODEL,OPENROUTER_FAST_MODEL])('uses the free server key and zero-price routing for default %s',async(modelId)=>{
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL',modelId);
  vi.stubEnv('OPENROUTER_API_KEY','operator-private-fixture');
  const send=vi.fn().mockResolvedValue(new Response('data: [DONE]\n\n'));
  vi.stubGlobal('fetch',send);
  mocks.ledger.mockResolvedValue({account:'openrouter',modelId});
  mocks.handler.mockImplementation(async(req:Request)=>{
    const config=resolveLlmConfig(req);
    expect(config).toMatchObject({apiKey:'operator-private-fixture',modelId});
    expect(config.maxTokens).toBeLessThanOrEqual(32768);
    await reserveExperienceAttempt();
    return modelFetch(`${config.baseUrl}/chat/completions`,{method:'POST',body:JSON.stringify({
      model:config.modelId,stream:true,messages:[{role:'user',content:'画一个流程图'}],
    })});
  });
  const response=await POST(new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw',{
    method:'POST',headers:{origin:'https://example.com','content-type':'application/json','x-autoflow-model':'forged-paid-model'},body:'{}',
  }));
  expect(response.ok).toBe(true);
  expect(await response.text()).not.toContain('operator-private-fixture');
  expect(send).toHaveBeenCalledOnce();
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({model:modelId,
    provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0}}});
  expect(mocks.ledger.mock.calls.map(call=>call[0])).toEqual(['begin','attempt','settle']);
});

it.each(['default','on','none'])('applies validated %s thinking to the real free-model transport',async(thinking)=>{
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL','');vi.stubEnv('OPENROUTER_API_KEY','operator-private-fixture');
  const send=vi.fn<typeof fetch>(async()=>new Response('data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":2,"completion_tokens_details":{"reasoning_tokens":0}}}\n\ndata: [DONE]\n\n'));
  vi.stubGlobal('fetch',send);mocks.ledger.mockResolvedValue({account:'openrouter',modelId:OPENROUTER_FREE_MODEL});
  mocks.handler.mockImplementation(async(req:Request)=>{
    const config=resolveLlmConfig(req),body=await req.json();
    expect(body.reasoningEffort).toBe(thinking);
    return new Response(await callLLMStream([{role:'user',content:'draw a rectangle'}],config,
      {reasoningEffort:body.reasoningEffort,includeUsage:true}));
  });
  const response=await POST(new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw&thinking='+thinking,{
    method:'POST',headers:{origin:'https://example.com','content-type':'application/json'},body:JSON.stringify({reasoningEffort:'low'}),
  }));
  expect(response.ok).toBe(true);expect(await response.text()).not.toContain('operator-private-fixture');
  expect(send).toHaveBeenCalledOnce();
  const payload=JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(payload.reasoning).toEqual(thinking==='default'?undefined:{enabled:thinking==='on'});
  expect(payload.provider).toMatchObject({allow_fallbacks:false,max_price:{prompt:0,completion:0}});
});

it.each([
  ['&model='+OPENROUTER_FAST_MODEL+'&thinking=none','{}',422],
  ['&thinking=low','{}',400],
  ['', '[]',400],
])('rejects unconfirmed settings or malformed bodies before quota reservation: %s',async(query,body,status)=>{
  vi.stubEnv('EXPERIENCE_ENABLED','true');vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL','');vi.stubEnv('OPENROUTER_API_KEY','operator-private-fixture');
  const response=await POST(new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw'+query,{
    method:'POST',headers:{origin:'https://example.com','content-type':'application/json'},body,
  }));
  expect(response.status).toBe(status);expect(mocks.ledger).not.toHaveBeenCalled();expect(mocks.handler).not.toHaveBeenCalled();
});
