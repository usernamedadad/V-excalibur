import {afterEach,expect,it,vi} from 'vitest';
import {POST} from '@/app/api/excalidraw/stream/route';
import {readSse} from '@/lib/excalidraw/native/sse';
import {sceneEditSignature} from '@/lib/diagram/planning/draftScene';

vi.mock('./rateLimit',()=>({checkRateLimit:()=>({allowed:true}),getRequestIp:()=> 'library-scene-fixture'}));
const sse=(delta:unknown,finish_reason?:string)=>`data: ${JSON.stringify({choices:[{delta,finish_reason}]})}\n\n`;
afterEach(()=>vi.unstubAllGlobals());

it.each(['generate','edit'] as const)('makes a discovered asset usable in %s without clearing the current scene',async mode=>{
  const elements=mode==='edit'?[{id:'manual',type:'text',x:17,y:29,text:'手动内容',strokeColor:'#1971c2'}]:[];
  const pool=[{libraryItemId:'doc-stock',name:'DocumentDB',aliases:['文档数据库'],width:60,height:65},
    {libraryItemId:'programmer-stock',name:'程序员',aliases:['programmer'],width:80,height:100}];
  const payloads:Record<string,any>[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{
    const payload=JSON.parse(String(init?.body));payloads.push(payload);
    if(payloads.length===1)return new Response(sse({tool_calls:[{index:0,id:'lookup-doc',type:'function',
      function:{name:'search_library',arguments:'{"queries":["文档数据库"]}'}}]},'tool_calls'));
    expect(JSON.parse(payload.messages.at(-1).content).results[0].items.map((item:{libraryItemId:string})=>item.libraryItemId)).toEqual(['doc-stock']);
    return new Response(sse({content:JSON.stringify({action:mode==='edit'?'edit':'create',title:'组件草图',note:'加入指定图案',removeIds:[],elements:[
      {id:'new-stock',type:'library',libraryItemId:'doc-stock',x:200,y:100,width:60,height:65},
    ]})},'stop'));
  }));
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify({apiKey:'fixture',baseUrl:'https://api.example.com/v1',modelId:'fixture'}))},
    body:JSON.stringify({projectId:'fixture',runId:mode,mode,prompt:'先查库，在画布右侧添加一个文档数据库图案',reasoningEffort:'default',elements,
      selectedIds:[],baseRevision:sceneEditSignature(elements),availableLibraryItems:pool,libraryCatalogue:true})}));
  const events=[];for await(const data of readSse(response.body!))events.push(JSON.parse(data));
  expect(events.at(-1)?.type).toBe('complete');
  const lookups=events.filter(event=>event.type==='library-tool');
  expect(lookups.map(event=>event.call.state)).toEqual(['running','complete']);
  expect(lookups[1].call.matches).toEqual([{id:'doc-stock',name:'DocumentDB'}]);
  expect(payloads).toHaveLength(2);expect(payloads[0].tools.map((tool:{function:{name:string}})=>tool.function.name)).toEqual(['read_library','search_library','get_library_items']);
  expect(payloads[0].response_format).toBeUndefined();
  expect(events.some(event=>event.type==='reset')).toBe(false);
  const records=events.flatMap(event=>event.type==='record'?[event.record]:[]);
  expect(records.filter(record=>record.type==='action').map(record=>record.action)).toEqual([mode==='edit'?'edit':'create']);
  expect(records.flatMap(record=>record.elements||[]).map(element=>element.id)).toEqual(['new-stock']);
  if(mode==='edit')expect(JSON.parse(payloads[0].messages[1].content).currentScene).toEqual(elements);
});
