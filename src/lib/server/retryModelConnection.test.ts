import { afterEach, expect, it, vi } from 'vitest';
import { retryModelConnection } from './retryModelConnection';
import { callLLMStream } from './aiService';
import { withExperienceModelPolicy } from './experience/modelPolicy';
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
const connectionError=()=>new TypeError('fetch failed',{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}});

it('retries one transient pre-response failure and reserves each shared provider attempt',async()=>{
  const reserve=vi.fn(),send=vi.fn().mockRejectedValueOnce(connectionError())
    .mockResolvedValueOnce(new Response('data: [DONE]\n\n'));
  vi.stubGlobal('fetch',send);
  const body=await withExperienceModelPolicy(()=>callLLMStream([],
    {apiKey:'fixture',baseUrl:'https://api.example.com/v1',modelId:'fixture',maxTokens:100}),undefined,false,reserve);
  expect(await new Response(body).text()).toContain('[DONE]');
  expect(send).toHaveBeenCalledTimes(2);expect(reserve).toHaveBeenCalledTimes(2);
});

it('does not retry authorization, invalid configuration or a spent budget',async()=>{
  for(const error of [new Error('INVALID_MODEL_CONFIG'),new Error('budget denied'),new Error('HTTP 401'),
    new TypeError('fetch failed',{cause:{code:'ENOTFOUND'}}),new TypeError('fetch failed',{cause:{code:'CERT_HAS_EXPIRED'}}),
    new TypeError('fetch failed',{cause:{code:'UND_ERR_SOCKET'}})]){
    const send=vi.fn().mockRejectedValue(error);
    await expect(retryModelConnection(send,new AbortController().signal)).rejects.toBe(error);
    expect(send).toHaveBeenCalledOnce();
  }
});

it('caps connection recovery at one retry and honors cancellation during the delay',async()=>{
  const send=vi.fn().mockRejectedValue(connectionError());
  await expect(retryModelConnection(send,new AbortController().signal)).rejects.toThrow('fetch failed');
  expect(send).toHaveBeenCalledTimes(2);
  const controller=new AbortController(),retry=vi.fn().mockRejectedValue(connectionError());
  const work=retryModelConnection(retry,controller.signal);controller.abort();
  await expect(work).rejects.toThrow();expect(retry).toHaveBeenCalledOnce();
});
it('never retries a reservation whose Redis response was lost after the non-idempotent write',async()=>{
  const error=connectionError(),reserve=vi.fn().mockRejectedValue(error),send=vi.fn();
  await expect(retryModelConnection(send,new AbortController().signal,reserve)).rejects.toBe(error);
  expect(reserve).toHaveBeenCalledOnce();expect(send).not.toHaveBeenCalled();
});
