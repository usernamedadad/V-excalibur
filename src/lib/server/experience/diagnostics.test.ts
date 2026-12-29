import { afterEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({set:vi.fn()}));
vi.mock('@/lib/redis',()=>({getRedisClient:()=>({set:mocks.set})}));
import { generationFailure, recordGenerationFailure } from './diagnostics';
import { meteredStream } from './meteredStream';

afterEach(()=>{vi.resetAllMocks();vi.useRealTimers();});
const task={taskId:'6f3fe204-9cb2-4e7a-8399-788e5759d7fb',modelId:'qwen3.8-flash',target:'image',outcome:'failed'};

it('stores only bounded metadata with expiration, never provider text or user content',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-06T01:00:00Z'));
  const detail=generationFailure({message:'模型返回的图形数据不完整 sk-secret private-image-data',status:422,
    diagnostic:{stage:'format',reason:'private-prompt',elementId:'private-name'}});
  await recordGenerationFailure({...task,secret:'must-not-be-saved'} as typeof task,detail,Date.now()-1234);
  const [key,body,options]=mocks.set.mock.calls[0];
  expect(key).toBe('autoflow:experience:diagnostic:v1:'+task.taskId);
  expect(JSON.parse(body)).toEqual({...task,category:'model_output',stage:'format',status:422,elapsedMs:1234,at:'2026-12-06T01:00:00.000Z'});
  expect(options).toEqual({ex:1209600,nx:true});expect(body).not.toMatch(/private|secret/);
});

it('classifies unsupported images separately from output validation and provider errors',()=>{
  expect(generationFailure({message:'这张图片暂不适合重绘为可编辑图形',status:422},'generating').category).toBe('unsupported_image');
  expect(generationFailure({message:'模型重绘超时',status:504}).category).toBe('timeout');
  expect(generationFailure({status:429}).category).toBe('provider_rate_limit');
  expect(generationFailure({message:'fetch failed'}).category).toBe('connection_error');
  expect(generationFailure({message:'模型输出被截断，原图未更改'}).category).toBe('model_output');
  expect(generationFailure({message:'AI 未能生成有效的 Mermaid 代码'}).category).toBe('model_output');
  expect(generationFailure({message:'生成连接提前结束，原图未更改'}).category).toBe('stream_interrupted');
  expect(generationFailure({message:'生成服务连接失败，原图未更改'}).category).toBe('connection_error');
});

it.each(['error','complete'])('keeps the observed %s result when the client closes its reader before EOF',async type=>{
  const controller=new AbortController(),settle=vi.fn().mockResolvedValue(undefined);
  const source=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({type,message:'模型输出被截断，原图未更改'})}\n\n`));}});
  const reader=meteredStream(source,controller.signal,settle).getReader();
  await reader.read();controller.abort(new DOMException('late timeout','TimeoutError'));await reader.cancel();
  expect(settle).toHaveBeenCalledTimes(1);
  expect(settle.mock.calls[0]).toEqual(type==='complete'?['succeeded']:['failed',{category:'model_output',code:'truncated',stage:'generating'}]);
});

it('retains native validation stage when the client disconnects',async()=>{
  const settle=vi.fn().mockResolvedValue(undefined);
  const source=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('data: {"type":"validation-status","stage":"presentation"}\n\n'));}});
  const reader=meteredStream(source,new AbortController().signal,settle).getReader();
  await reader.read();await reader.cancel();
  expect(settle).toHaveBeenCalledExactlyOnceWith('cancelled',{category:'cancelled',stage:'presentation'});
});

it('observes fragmented SSE without changing bytes and preserves the last allowed failure stage',async()=>{
  const payload='data: {"type":"progress","stage":"reviewing"}\n\ndata: {"type":"error","message":"这张图片暂不适合重绘","status":422}\n\n';
  const bytes=new TextEncoder().encode(payload),settle=vi.fn().mockResolvedValue(undefined);
  const source=new ReadableStream<Uint8Array>({start(c){for(let n=0;n<bytes.length;n+=7)c.enqueue(bytes.slice(n,n+7));c.close();}});
  expect(await new Response(meteredStream(source,new AbortController().signal,settle)).text()).toBe(payload);
  expect(settle).toHaveBeenCalledExactlyOnceWith('failed',{category:'unsupported_image',stage:'reviewing',status:422});
});

it('distinguishes server timeout, client cancellation and incomplete output',async()=>{
  for(const reason of [new DOMException('timeout','TimeoutError'),new DOMException('closed','AbortError')]){
    const controller=new AbortController();controller.abort(reason);const settle=vi.fn().mockResolvedValue(undefined);
    await new Response(meteredStream(new Response('').body!,controller.signal,settle)).text();
    expect(settle).toHaveBeenCalledExactlyOnceWith(reason.name==='TimeoutError'?'failed':'cancelled',
      {category:reason.name==='TimeoutError'?'timeout':'cancelled',stage:'generating'});
  }
  const settle=vi.fn().mockResolvedValue(undefined);
  await new Response(meteredStream(new Response('data: {"type":"reasoning-delta","text":"secret"}\n\n').body!,new AbortController().signal,settle)).text();
  expect(settle).toHaveBeenCalledExactlyOnceWith('failed',{category:'stream_interrupted',stage:'generating',termination:'response_eof'});
});

it('does not turn diagnostic storage failure into a generation failure or leak the error',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  mocks.set.mockRejectedValueOnce(new Error('provider-secret'));
  await expect(recordGenerationFailure(task,{category:'model_output',stage:'format'},Date.now())).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalledExactlyOnceWith('[generation-diagnostic] write_failed');warn.mockRestore();
});

it.each([true,false])('keeps a real native reply when the client closes immediately, iff opted in (%s)',async accepted=>{
  const settle=vi.fn().mockResolvedValue(undefined),c=new AbortController();
  const source=new ReadableStream<Uint8Array>({start(ctrl){ctrl.enqueue(new TextEncoder().encode('data: {"type":"reply","text":"Actual answer"}\n\n'));}});
  const reader=meteredStream(source,c.signal,settle,accepted).getReader();
  await reader.read();await reader.cancel();expect(settle).toHaveBeenCalledExactlyOnceWith(...(accepted?['succeeded']:['cancelled',{category:'cancelled',stage:'generating'}]));
});
it('does not count an empty reply as success',async()=>{
  const settle=vi.fn().mockResolvedValue(undefined);
  await new Response(meteredStream(new Response('data: {"type":"reply","text":"  "}\n\n').body!,new AbortController().signal,settle,true)).text();
  expect(settle).toHaveBeenCalledExactlyOnceWith('failed',{category:'stream_interrupted',stage:'generating',termination:'response_eof'});
});
it('uses the same SSE terminal framing as the client for multiline data and a final frame at EOF',async()=>{
  const payload='data: {"type":\r\ndata: "complete"}\r\n',settle=vi.fn().mockResolvedValue(undefined);
  expect(await new Response(meteredStream(new Response(payload).body!,new AbortController().signal,settle)).text()).toBe(payload);
  expect(settle).toHaveBeenCalledExactlyOnceWith('succeeded');
});
