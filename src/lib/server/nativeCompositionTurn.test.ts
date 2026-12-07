import {beforeEach,expect,it,vi} from 'vitest';
import {callLLMStream} from './aiService';
import {streamCompositionTurn} from './nativeCompositionTurn';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';
vi.mock('./aiService',()=>({callLLMStream:vi.fn()}));
vi.mock('./experience/modelPolicy',()=>({recordExperienceUsage:vi.fn(),experienceOutputLimit:()=>undefined}));
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:16000};
const frame=(delta:unknown,finish?:string)=>new TextEncoder().encode(`data: ${JSON.stringify({choices:[{delta,finish_reason:finish}]})}\n\n`);
beforeEach(()=>vi.clearAllMocks());
it('streams the explanation before tool arguments finish and keeps JSON out of the reply',async()=>{
  let controller!:ReadableStreamDefaultController<Uint8Array>;
  vi.mocked(callLLMStream).mockResolvedValue(new ReadableStream({start(c){controller=c;}}));
  const events:NativeEvent[]=[];
  const task=streamCompositionTurn([],config,{},e=>events.push(e));
  controller.enqueue(frame({reasoning_content:'保持上一轮的构图上下文。'}));
  controller.enqueue(frame({content:'按接入、业务、数据三层组织。'}));
  await vi.waitFor(()=>expect(events.some(e=>e.type==='note-delta')).toBe(true));
  controller.enqueue(frame({tool_calls:[{index:0,id:'plan',function:{name:'submit_composition_plan',arguments:'{"title":'}}]}));
  controller.enqueue(frame({tool_calls:[{index:0,function:{arguments:'"架构"}'}}]},'tool_calls'));controller.close();
  const result=await task;
  expect(result.toolCalls?.[0].function.arguments).toBe('{"title":"架构"}');
  expect(result.assistantMessage?.reasoning_content).toBe('保持上一轮的构图上下文。');
  expect(events.filter(e=>e.type==='note-delta')).toEqual([{type:'note-delta',text:'按接入、业务、数据三层组织。'}]);
  expect(events.filter(e=>e.type==='first-token')).toHaveLength(1);
});
it('does not expose a JSON plan returned by a provider without tool support',async()=>{
  vi.mocked(callLLMStream).mockResolvedValue(new ReadableStream({start(c){
    c.enqueue(frame({content:'{"title":"架构"}'},'stop'));c.close();
  }}));
  const events:NativeEvent[]=[];
  expect((await streamCompositionTurn([],config,{},e=>events.push(e))).content).toBe('{"title":"架构"}');
  expect(events.some(e=>e.type==='note-delta')).toBe(false);
});
it('cancels the provider reader while planning is still streaming',async()=>{
  const cancelled=vi.fn();
  vi.mocked(callLLMStream).mockResolvedValue(new ReadableStream({start(c){c.enqueue(frame({content:'先安排主体。'}));},cancel:cancelled}));
  const abort=new AbortController(),events:NativeEvent[]=[];
  const task=streamCompositionTurn([],config,{signal:abort.signal},e=>events.push(e));
  await vi.waitFor(()=>expect(events.some(e=>e.type==='note-delta')).toBe(true));
  abort.abort();await expect(task).rejects.toMatchObject({name:'AbortError'});
  expect(cancelled).toHaveBeenCalledOnce();
});
