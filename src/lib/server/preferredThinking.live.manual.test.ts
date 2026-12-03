import { expect,it } from 'vitest';
import { loadEnvFile } from 'node:process';
import { mkdirSync,writeFileSync } from 'node:fs';
import { callLLMStream } from './aiService';
import { withNativeGenerationObservation,type NativeGenerationObservation } from './nativeGenerationObservation';
import { readSse } from '@/lib/excalidraw/native/sse';

it.skipIf(process.env.RUN_PREFERRED_THINKING!=='1')('checks one low-thinking request without storing private reasoning',async()=>{
  loadEnvFile('.env.local');
  const config={apiKey:process.env.LLM_API_KEY!,baseUrl:process.env.LLM_BASE_URL!,modelId:'qwen3.8-max',maxTokens:16000};
  if(!config.apiKey||!config.baseUrl)throw new Error('Missing local model configuration');
  const observations:NativeGenerationObservation[]=[],startedAt=Date.now();
  let answer='',reasoningChars=0,finished=false,firstTokenMs:number|undefined;
  const stream=await withNativeGenerationObservation(event=>observations.push(event),()=>callLLMStream([{role:'user',content:'请只回复 OK，不要添加其他文字。'}],config,
    {reasoningEffort:'on',useProviderOutputLimit:true,includeUsage:true,timeoutMs:120000,signal:AbortSignal.timeout(120000)}));
  for await(const frame of readSse(stream)){
    if(frame==='[DONE]')continue;
    const value=JSON.parse(frame),choice=value.choices?.[0];
    if(typeof choice?.delta?.reasoning_content==='string')reasoningChars+=choice.delta.reasoning_content.length;
    if(typeof choice?.delta?.content==='string'){firstTokenMs??=Date.now()-startedAt;answer+=choice.delta.content;}
    if(choice?.finish_reason==='stop')finished=true;
  }
  const result={model:config.modelId,requests:observations.filter(e=>e.type==='request'),elapsedMs:Date.now()-startedAt,firstTokenMs,reasoningChars,finished,answer:answer.trim()};
  mkdirSync('output/research/preferred-thinking-20261028',{recursive:true});
  writeFileSync('output/research/preferred-thinking-20261028/result.json',JSON.stringify(result,null,2));
  expect(finished).toBe(true);expect(answer.trim()).toBe('OK');
},180000);
