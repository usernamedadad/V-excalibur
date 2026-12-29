import {afterEach, expect, it, vi} from 'vitest';
import {POST} from '@/app/api/excalidraw/stream/route';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';
import {readSse} from '@/lib/excalidraw/native/sse';
import {nativeResponseFormat} from './nativeResponseFormat';

vi.mock('./rateLimit',()=>({checkRateLimit:()=>({allowed:true}),getRequestIp:()=> 'native-conversation-fixture'}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
const config={apiKey:'fixture',baseUrl:'https://api.example.com/v1',modelId:'fixture'};
const shape={id:'alpha',type:'rectangle',x:0,y:0,width:180,height:70};
const other={...shape,id:'beta',x:260};
const sse=(delta:unknown,finish_reason?:string)=>`data: ${JSON.stringify({choices:[{delta,finish_reason}]})}\n\n`;
const stream=(content:string,finish='stop')=>[...content].map(content=>sse({content})).join('')+sse({},finish)+'data: [DONE]\n\n';
const request=(overrides:Record<string,unknown>={},endpoint=config)=>new Request('http://localhost/api/excalidraw/stream',{
  method:'POST',headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(endpoint))},
  body:JSON.stringify({projectId:'fixture',runId:'fixture',mode:'edit',prompt:'What do these nodes mean?',reasoningEffort:'default',elements:[shape,other],
    baseRevision:'',selectedIds:[],availableLibraryItems:[],replySupported:true,...overrides}),
});
async function collect(req:Request){
  const events:NativeEvent[]=[];
  for await(const data of readSse((await POST(req)).body!))events.push(JSON.parse(data));
  return events;
}
const answer='Alpha and Beta are independent components. Which would you like to change?';
const drawing={action:'edit',note:'Red Alpha',title:'New',removeIds:[],elements:[{...shape,strokeColor:'#f00'}]};
const replyEnvelope={action:'reply',note:answer,title:'Reply',removeIds:[],elements:[]};
it.each([
  answer,
  JSON.stringify({action:'reply',text:answer}),
  JSON.stringify(replyEnvelope),
  JSON.stringify({text:answer,action:'reply'}),
  '```json\n'+JSON.stringify(replyEnvelope)+'\n```',
])('returns only one terminal reply for split content: %s',async content=>{
  const fetch=vi.fn(async()=>new Response(stream(content)));vi.stubGlobal('fetch',fetch);
  const events=await collect(request());
  expect(events.at(-1)).toEqual({type:'reply',text:answer});
  expect(events.filter(e=>e.type==='record'||e.type==='complete'||e.type==='generation-reset'||e.type==='title')).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('accepts an empty-canvas question and passes bounded conversational context unchanged',async()=>{
  const conversation=[{role:'user',content:'What can you draw?'},{role:'assistant',content:'I can draw diagrams.'}];
  let payload:any;
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{payload=JSON.parse(String(init?.body));return new Response(stream(JSON.stringify(replyEnvelope)));}));
  const events=await collect(request({mode:'generate',elements:[],conversation,intentPrompt:'What can you draw?',prompt:'What can you draw?\nAttachment: unrelated drawing data'}));
  expect(events.at(-1)).toEqual({type:'reply',text:answer});
  expect(JSON.parse(payload.messages[1].content).conversation).toEqual(conversation);
  expect(JSON.parse(payload.messages[1].content).currentUserRequest).toBe('What can you draw?');
  expect(payload.messages[0].content).toContain('ordinary conversation');
});
it('returns a safe no-op reply, never repeats a claimed mutation',async()=>{
  const fetch=vi.fn(async()=>new Response(stream(JSON.stringify({...drawing,note:'All changes applied.',elements:[]}))));
  vi.stubGlobal('fetch',fetch);
  const events=await collect(request());
  expect(events.at(-1)).toEqual({type:'reply',text:'The drawing was not changed.'});
  expect(events.filter(e=>e.type==='record'||e.type==='complete'||e.type==='generation-reset'||e.type==='title')).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it.each([
  '{"action":"edit","note":"Oops",',
  '{"action":"reply","text":"Answer","removeIds":["alpha"]}',
  JSON.stringify({...replyEnvelope,elements:[shape]}),
  'Here is the result: {"action":"edit","elements":[',
  JSON.stringify({...drawing,action:'replace',elements:[]}),
])('rejects malformed drawing or mixed reply: %s',async content=>{
  const mock=vi.fn(async()=>new Response(stream(content)));vi.stubGlobal('fetch',mock);
  const events=await collect(request());
  expect(events.at(-1)?.type).toBe('error');
  expect(events.some(e=>e.type==='reply'||e.type==='complete')).toBe(false);
});
it('accepts long explanations within the ordinary reply limit',async()=>{
  const note='x'.repeat(1201);
  const mock=vi.fn(async()=>new Response(stream(JSON.stringify({...replyEnvelope,note}))));
  vi.stubGlobal('fetch',mock);
  expect((await collect(request())).at(-1)).toEqual({type:'reply',text:note});
  expect(mock).toHaveBeenCalledTimes(1);
});
it.each([JSON.stringify({...replyEnvelope,note:'x'.repeat(12001)}),
  JSON.stringify({...replyEnvelope,elements:[shape]}),'{"action":"reply","text":"unfinished',
  'x'.repeat(12001)])('never repairs an invalid answer as a drawing',async content=>{
  const mock=vi.fn().mockResolvedValueOnce(new Response(stream(content)))
    .mockResolvedValueOnce(new Response(stream(JSON.stringify(drawing))));
  vi.stubGlobal('fetch',mock);
  const events=await collect(request());
  expect(mock).toHaveBeenCalledTimes(1);
  expect(events.at(-1)?.type).toBe('error');
  expect(events.some(e=>e.type==='record'||e.type==='complete')).toBe(false);
});
it('does not promote structural correction to a reply',async()=>{
  let count=0;vi.stubGlobal('fetch',vi.fn(async()=>new Response(stream(++count===1?'{"action":"edit",':answer))));
  const events=await collect(request());
  expect(count).toBe(2);expect(events.at(-1)?.type).toBe('error');expect(events.some(e=>e.type==='reply')).toBe(false);
});
it('does not accept truncated plain text as a finished reply',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(stream(answer,'length'))));
  expect((await collect(request())).at(-1)?.type).toBe('error');
});
it('does not enable new reply semantics for legacy callers',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(stream(answer))));
  const events=await collect(request({replySupported:false}));
  expect(events.at(-1)?.type).toBe('error');expect(events.some(e=>e.type==='reply')).toBe(false);
});
it('preserves actual drawing previews before upstream finish for opt-in requests',async()=>{
  let end!:()=>void,finished=false;const encoder=new TextEncoder();
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ReadableStream({start(controller){
    controller.enqueue(encoder.encode(sse({content:JSON.stringify(drawing)})));
    end=()=>{finished=true;controller.enqueue(encoder.encode(sse({},'stop')));controller.close();};
  }}))));
  const events:NativeEvent[]=[];
  try{
    for await(const data of readSse((await POST(request())).body!)){
      const e:NativeEvent=JSON.parse(data);events.push(e);
      if(e.type==='record'&&e.record.type==='upsert'){expect(finished).toBe(false);end();}
    }
  }finally{if(!finished)end?.();}
  expect(events.at(-1)?.type).toBe('complete');
  expect(events.flatMap(e=>e.type==='record'?[e.record.type]:[])).toEqual(['action','note','upsert','finish']);
});
it('accepts a reply after a real catalogue tool turn',async()=>{
  let count=0;const requests:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{
    requests.push(JSON.parse(String(init?.body)));
    if(++count===1)return new Response(sse({tool_calls:[{index:0,id:'lookup',type:'function',function:{name:'search_library',arguments:'{"queries":["DocumentDB"]}'}}]},'tool_calls'));
    return new Response(stream(JSON.stringify(replyEnvelope)));
  }));
  const events=await collect(request({libraryCatalogue:true,availableLibraryItems:[{libraryItemId:'doc-stock',name:'DocumentDB',aliases:[],width:60,height:65}]}));
  expect(events.at(-1)).toEqual({type:'reply',text:answer});
  expect(events.some(e=>e.type==='library-tool')).toBe(true);
  expect(events.some(e=>e.type==='record'||e.type==='complete')).toBe(false);
  expect(count).toBe(2);expect(requests[0].response_format).toBeUndefined();
  expect(requests[1].messages.at(-1).role).toBe('tool');
});
it('extends only opted-in constrained providers without weakening legacy schema',()=>{
  const qwen={baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen4-max'};
  const legacy=nativeResponseFormat(qwen,'generate'),active=nativeResponseFormat(qwen,'generate',true);
  if(legacy.type!=='json_schema'||active.type!=='json_schema')throw Error('Expected schemas');
  const a=active.json_schema.schema.properties as any,l=legacy.json_schema.schema.properties as any;
  expect(a.action.enum).toEqual([...l.action.enum,'reply']);
  expect(a.elements.minItems).toBe(0);expect(l.elements.minItems).toBe(1);
});


it('uses Anthropic native text deltas as a reply without correction',async()=>{
  const chunks=[{type:'message_start',message:{usage:{input_tokens:12}}},
    {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
    ...[answer.slice(0,13),answer.slice(13)].map(text=>({type:'content_block_delta',index:0,delta:{type:'text_delta',text}})),
    {type:'content_block_stop',index:0},{type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:10}},{type:'message_stop'}];
  const body=chunks.map(e=>`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const fetch=vi.fn(async()=>new Response(body));vi.stubGlobal('fetch',fetch);
  const events=await collect(request({}, {...config,baseUrl:'https://api.anthropic.com/v1',modelId:'claude-sonnet-fixture'}));
  expect(events.at(-1)).toEqual({type:'reply',text:answer});
  expect(events.some(e=>e.type==='record'||e.type==='complete')).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('does not automatically replay a customer-supplied model after an early disconnect',async()=>{
 const fetch=vi.fn(async()=>new Response(sse({content:'{"act'})));vi.stubGlobal('fetch',fetch);
 const events=await collect(request());
 expect(fetch).toHaveBeenCalledTimes(1);expect(events.at(-1)?.type).toBe('error');
 expect(events.some(e=>e.type==='generation-reset'||e.type==='complete')).toBe(false);
});


it('recovers valid scene JSON wrapped in polite prose without wasting a retry',async()=>{
 const wrapped=`好的，这是为您绘制的架构图：\n\`\`\`json\n${JSON.stringify(drawing)}\n\`\`\`\n希望符合您的需求。`;
 const fetch=vi.fn(async()=>new Response(stream(wrapped)));vi.stubGlobal('fetch',fetch);
 const events=await collect(request());
 expect(fetch).toHaveBeenCalledTimes(1);
 expect(events.at(-1)?.type).toBe('complete');
 expect(events.some(e=>e.type==='record'&&e.record.type==='upsert')).toBe(true);
});

it('allows structural repair when prose wraps a malformed drawing fragment instead of failing immediately',async()=>{
 const broken='好的，我先为您生成：\n{"action":"edit","note":"说明","title":"图","elements":[{"id":"bad","type":"rectangle"';
 const fetch=vi.fn()
  .mockResolvedValueOnce(new Response(stream(broken)))
  .mockResolvedValueOnce(new Response(stream(JSON.stringify(drawing))));
 vi.stubGlobal('fetch',fetch);
 const events=await collect(request());
 expect(fetch).toHaveBeenCalledTimes(2);
 expect(events.some(e=>e.type==='generation-reset')).toBe(true);
 expect(events.at(-1)?.type).toBe('complete');
});
