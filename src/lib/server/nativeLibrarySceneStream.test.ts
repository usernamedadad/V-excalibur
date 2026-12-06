import {afterEach,expect,it,vi} from 'vitest';
import {callLLMStream,type LLMMessage} from './aiService';
import {streamNativeLibraryScene} from './nativeLibrarySceneStream';
import {nativeSceneLibraryContext} from './nativeLibraryContext';

vi.mock('./aiService',()=>({callLLMStream:vi.fn()}));
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:16000};
const pool=[{libraryItemId:'doc',name:'DocumentDB',aliases:['文档数据库'],width:60,height:65},
  {libraryItemId:'person',name:'程序员',aliases:['programmer'],width:80,height:100}];
const options={signal:new AbortController().signal,responseFormat:{type:'json_object' as const}};
const frame=(delta:unknown,finish_reason?:string)=>({choices:[{delta,finish_reason}]});
const response=(...events:unknown[])=>new Response(events.map(event=>`data: ${JSON.stringify(event)}\n\n`).join('')).body!;
const tool=(name:string,args:string,id='lookup')=>frame({tool_calls:[{index:0,id,type:'function',function:{name,arguments:args}}]});
it('ends on DONE even when the connection remains open and a gateway omits finish_reason',async()=>{
  const cancel=vi.fn();
  vi.mocked(callLLMStream).mockResolvedValueOnce(new ReadableStream({start(c){
    c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame({content:'{"action":"create","elements":[]}'}))}\n\ndata: [DONE]\n\n`));
  },cancel}));
  const values=await collect();expect(values.at(-1)?.choices[0].finish_reason).toBe('stop');expect(cancel).toHaveBeenCalledOnce();
});
async function collect(messages:LLMMessage[]=[]){
  const events=[];
  for await(const data of streamNativeLibraryScene(messages,config,pool,options))events.push(JSON.parse(data));
  return events;
}
afterEach(()=>vi.clearAllMocks());

it('streams a direct scene before provider EOF with no extra planning call',async()=>{
  let finish!:()=>void;
  vi.mocked(callLLMStream).mockImplementationOnce(async()=>new ReadableStream({start(controller){
    const encoder=new TextEncoder();
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame({content:'{"action":"create",'}))}\n\n`));
    finish=()=>{controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame({content:'"elements":[]}'},'stop'))}\n\n`));controller.close();};
  }}));
  const iterator=streamNativeLibraryScene([],config,pool,options);
  expect(JSON.parse((await iterator.next()).value!).choices[0].delta.content).toBe('{"action":"create",');
  expect(callLLMStream).toHaveBeenCalledTimes(1);finish();
  for await(const unused of iterator)void unused;
  expect(vi.mocked(callLLMStream).mock.calls[0][2]?.responseFormat).toBeUndefined();
});

it('keeps split native tool arguments and real results in the same edit conversation',async()=>{
  const messages:LLMMessage[]=[{role:'user',content:'edit current scene'}];
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(frame({reasoning_content:'本轮需要保留的思考'}),tool('search_library','{"queries":['),
    frame({tool_calls:[{index:0,function:{arguments:'"文档数据库"]}'}}]}),frame({},'tool_calls')))
    .mockResolvedValueOnce(response(frame({content:'{"action":"edit","elements":[]}'},'stop')));
  const events=await collect(messages);
  expect(messages[1].tool_calls?.[0].function.arguments).toBe('{"queries":["文档数据库"]}');
  expect(messages[1].reasoning_content).toBe('本轮需要保留的思考');
  expect(JSON.parse(String(messages[2].content)).results[0].items.map((item:{libraryItemId:string})=>item.libraryItemId)).toEqual(['doc']);
  expect(messages[2]).toMatchObject({role:'tool',tool_call_id:'lookup'});
  expect(events.filter(event=>event.choices?.[0]?.finish_reason)).toEqual([frame({},'stop')]);
  expect(events.some(event=>event.choices[0].delta.content?.includes('"edit"'))).toBe(true);
});

it('does not send lookup narration into the scene decoder, and keeps usage',async()=>{
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(frame({content:'先查素材'}),tool('get_library_items','{"ids":["doc"]}'),
    {...frame({},'tool_calls'),usage:{prompt_tokens:10,completion_tokens:3}}))
    .mockResolvedValueOnce(response(frame({content:'{"elements":[]}'},'stop')));
  const events=await collect();
  expect(events.flatMap(event=>event.choices[0].delta.content||[]).join('')).toBe('{"elements":[]}');
  expect(events.find(event=>event.usage)?.usage.prompt_tokens).toBe(10);
});
it('streams the model layout preamble while lookup is pending without treating it as drawing JSON',async()=>{
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(frame({content:'上方接入，下方并列放置服务。'}),tool('search_library','{"queries":["文档数据库"]}'),frame({},'tool_calls')))
    .mockResolvedValueOnce(response(frame({content:'{"elements":[]}'},'stop')));
  const notes:string[]=[],deltas=[];
  for await(const raw of streamNativeLibraryScene([],config,pool,options,undefined,{onNoteDelta:text=>notes.push(text)}))deltas.push(JSON.parse(raw));
  expect(notes.join('')).toBe('上方接入，下方并列放置服务。');
  expect(deltas.flatMap(event=>event.choices[0].delta.content||[]).join('')).toBe('{"elements":[]}');
});

it('disables tools after two lookups instead of drawing an intermediate scene or looping',async()=>{
  vi.mocked(callLLMStream).mockImplementation(async(_messages,_config,opts)=>opts?.tools
    ?response(tool('search_library','{"queries":["不存在"]}'),frame({},'tool_calls'))
    :response(frame({content:'{"elements":[]}'},'stop')));
  await collect();
  expect(callLLMStream).toHaveBeenCalledTimes(3);
  expect(vi.mocked(callLLMStream).mock.calls[2][2]?.tools).toBeUndefined();
  expect(vi.mocked(callLLMStream).mock.calls[2][2]?.responseFormat).toEqual(options.responseFormat);
});

it('returns malformed tool arguments to the model for correction without inventing items',async()=>{
  const messages:LLMMessage[]=[];
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(tool('search_library','not JSON'),frame({},'tool_calls')))
    .mockResolvedValueOnce(response(frame({content:'{"elements":[]}'},'stop')));
  await collect(messages);
  expect(JSON.parse(String(messages[1].content))).toHaveProperty('error');
});

it('preserves signed provider content for the next tool turn',async()=>{
  const providerContent=[{type:'thinking',thinking:'plan',signature:'signed'},{type:'tool_use',id:'lookup',name:'search_library',input:{queries:['文档数据库']}}];
  const messages:LLMMessage[]=[];
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(tool('search_library','{"queries":["文档数据库"]}'),
    {...frame({},'tool_use'),providerContent}))
    .mockResolvedValueOnce(response(frame({content:'{"elements":[]}'},'end_turn')));
  await collect(messages);expect(messages[0].providerContent).toEqual(providerContent);
});

it('rejects a cut-off lookup and mixed drawing/tool output before executing any tool',async()=>{
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(tool('search_library','{"queries":[')));
  await expect(collect()).rejects.toThrow('提前结束');
  vi.mocked(callLLMStream).mockResolvedValueOnce(response(frame({content:'{"elements":['}),tool('search_library','{}'),frame({},'tool_calls')));
  await expect(collect()).rejects.toThrow('开始绘图后');
});

it('includes current-instance hints but does not insert the full discovery catalogue into the prompt',()=>{
  const hints=nativeSceneLibraryContext(pool,'调整现有图案的颜色',['doc']);
  expect(hints).toMatchObject({rows:[['doc','DocumentDB',60,65,['文档数据库']]]});
  expect(nativeSceneLibraryContext(pool,'画文档数据库',[])).toEqual(hints);
  expect(nativeSceneLibraryContext(pool,'画数据库',[])).toEqual([]);
});
