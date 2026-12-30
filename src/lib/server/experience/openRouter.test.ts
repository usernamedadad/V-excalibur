import { afterEach, expect, it, vi } from 'vitest';
import { experienceConfig } from './config';
import { freeOpenRouterRequest, OPENROUTER_BASE_URL, OPENROUTER_FREE_MODEL, OPENROUTER_FAST_MODEL } from './openRouter';
import { sharedModelForRequest } from './models';

afterEach(()=>vi.unstubAllEnvs());

function configure() {
  vi.stubEnv('EXPERIENCE_ENABLED','true');
  vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-free');
  vi.stubEnv('OPENROUTER_API_KEY','test-key-not-a-real-credential');
  vi.stubEnv('EXPERIENCE_BILLING_VERIFIED','false');
  vi.stubEnv('EXPERIENCE_DAILY_BUDGET_CNY','0');
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL','');
}

it('opens only the free preset with a zero budget and no paid-account configuration',()=>{
  configure();
  vi.stubEnv('EXPERIENCE_MODELS',JSON.stringify([{id:'paid-model'}]));
  vi.stubEnv('EXPERIENCE_ACCOUNTS','invalid-paid-account-json');
  const config=experienceConfig();
  expect(config.dailyBudget).toBe(0);
  expect(config.models.map(model=>model.id)).toEqual([OPENROUTER_FREE_MODEL,OPENROUTER_FAST_MODEL]);
  expect(config.models[0]).toMatchObject({id:OPENROUTER_FREE_MODEL,textCost:0,supportsThinking:true});
  expect(config.accounts[0]).toMatchObject({baseUrl:OPENROUTER_BASE_URL,budget:0,dailyCallLimit:50,minuteCallLimit:20});
  expect(sharedModelForRequest(config.models,undefined,'image')).toHaveProperty('error');
  expect(sharedModelForRequest(config.models,'paid-model','mermaid')).toHaveProperty('error');
});

it('selects the configured free default without granting image access to a text-only model',()=>{
  configure();vi.stubEnv('OPENROUTER_DEFAULT_MODEL',OPENROUTER_FAST_MODEL);
  const config=experienceConfig();
  expect(config.models[0].id).toBe(OPENROUTER_FAST_MODEL);
  expect(sharedModelForRequest(config.models,undefined,'image')).toHaveProperty('error');
  expect(sharedModelForRequest(config.models,OPENROUTER_FREE_MODEL,'image')).toHaveProperty('error');
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL','paid-model');
  expect(()=>experienceConfig()).toThrow('默认模型');
});

it.each([
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'baidu/ernie-5.5-flash-preview:free',
])('migrates the retired default %s to the primary free model',id=>{
  configure();vi.stubEnv('OPENROUTER_DEFAULT_MODEL',id);
  expect(experienceConfig().models[0].id).toBe(OPENROUTER_FREE_MODEL);
});

it('guards the second free model with the same zero-price routing and no paid fallback',()=>{
  const result=freeOpenRouterRequest(new URL(`${OPENROUTER_BASE_URL}/chat/completions`),{
    method:'POST',body:JSON.stringify({model:OPENROUTER_FAST_MODEL,messages:[]}),
  },OPENROUTER_FAST_MODEL);
  expect(JSON.parse(result.body as string)).toMatchObject({model:OPENROUTER_FAST_MODEL,
    provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0}}});
});

it('requires a server key only when the free service is enabled',()=>{
  configure();vi.stubEnv('OPENROUTER_API_KEY','');
  expect(()=>experienceConfig()).toThrow('API Key');
  vi.stubEnv('EXPERIENCE_ENABLED','false');
  expect(experienceConfig().enabled).toBe(false);
});

it('rejects unknown service names instead of reverting to a paid service',()=>{
  vi.stubEnv('EXPERIENCE_PROVIDER','openrouter-typo');
  expect(()=>experienceConfig()).toThrow('服务商');
});

it('pins the free model, zero pricing and output ceiling without changing default reasoning',()=>{
  const request={method:'POST',headers:{Authorization:'Bearer fixture'},body:JSON.stringify({
    model:OPENROUTER_FREE_MODEL,max_tokens:64000,messages:[{role:'user',content:'画一个流程图'}],
    provider:{max_price:{prompt:100},allow_fallbacks:true},
  })};
  const result=freeOpenRouterRequest(new URL(`${OPENROUTER_BASE_URL}/chat/completions`),request,OPENROUTER_FREE_MODEL);
  const body=JSON.parse(result.body as string);
  expect(body).toMatchObject({model:OPENROUTER_FREE_MODEL,max_tokens:32768,
    provider:{max_price:{prompt:0,completion:0},allow_fallbacks:false}});
  expect(body).not.toHaveProperty('reasoning');
  expect(result.headers).toEqual(request.headers);
});

it.each([
  ['https://other.example/api/v1/chat/completions',{model:OPENROUTER_FREE_MODEL}],
  [`${OPENROUTER_BASE_URL}/chat/completions`,{model:'google/paid-model'}],
  [`${OPENROUTER_BASE_URL}/chat/completions`,{model:OPENROUTER_FREE_MODEL,models:['paid-fallback']}],
  [`${OPENROUTER_BASE_URL}/chat/completions`,{model:OPENROUTER_FREE_MODEL,plugins:[{id:'web'}]}],
])('blocks unsafe free routing before dispatch: %s',(url,body)=>{
  expect(()=>freeOpenRouterRequest(new URL(url),{method:'POST',body:JSON.stringify(body)},OPENROUTER_FREE_MODEL)).toThrow();
});
