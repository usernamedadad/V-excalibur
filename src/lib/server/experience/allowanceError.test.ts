import { expect, it, vi } from 'vitest';
vi.mock('@/lib/server/modelFetch',()=>({modelFetch:vi.fn()}));
import { modelFetch } from '@/lib/server/modelFetch';
import { callLLMText } from '@/lib/server/aiService';
import { withExperienceModelPolicy } from './modelPolicy';
import { ExperienceError } from './ledger';
import { OPENROUTER_FREE_MODEL } from './openRouter';

it('preserves a local allowance error without transport retries or a misleading connection error',async()=>{
  const reserve=vi.fn().mockRejectedValue(new ExperienceError('免费模型请求较多，请稍后再试'));
  await expect(withExperienceModelPolicy(()=>callLLMText([{role:'user',content:'画一个流程图'}],{
    apiKey:'fixture',baseUrl:'https://openrouter.ai/api/v1',modelId:OPENROUTER_FREE_MODEL,maxTokens:32768,
  }),undefined,false,reserve,OPENROUTER_FREE_MODEL)).rejects.toThrow('免费模型请求较多');
  expect(reserve).toHaveBeenCalledOnce();
  expect(modelFetch).not.toHaveBeenCalled();
});
