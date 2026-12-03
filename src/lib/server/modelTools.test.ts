import {afterEach,expect,it,vi} from 'vitest';
import {callLLMText} from './aiService';
import type {ModelTool} from './modelTools';
const tools:ModelTool[]=[{type:'function',function:{name:'search_library',description:'Look up stock',parameters:{type:'object',properties:{queries:{type:'array',items:{type:'string'}}},required:['queries']}}}];
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:16000};
const call={id:'lookup-1',type:'function',function:{name:'search_library',arguments:'{"queries":["文档数据库"]}'}};
afterEach(()=>vi.unstubAllGlobals());
it('preserves native tool calls and tool results through the OpenAI-compatible transport',async()=>{
 const fetch=vi.fn().mockImplementation(async()=>new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{content:null,tool_calls:[call]}}]})));
 vi.stubGlobal('fetch',fetch);
 const first=await callLLMText([{role:'user',content:'画图'}],config,{tools,transportAttempts:1});
 expect(first.toolCalls).toEqual([call]);
 await callLLMText([first.assistantMessage!,{role:'tool',tool_call_id:'lookup-1',content:'{"items":[]}'}],config,{tools,transportAttempts:1});
 const sent=JSON.parse(fetch.mock.calls[1][1].body);
 expect(sent.tools).toEqual(tools);expect(sent.messages[1].tool_call_id).toBe('lookup-1');
});
it('maps calls and results to Anthropic blocks and preserves provider thinking signatures',async()=>{
 const content=[{type:'thinking',thinking:'brief reasoning',signature:'signed'},
  {type:'tool_use',id:'lookup-1',name:'search_library',input:{queries:['文档数据库']}}];
 const fetch=vi.fn().mockImplementation(async()=>new Response(JSON.stringify({content,stop_reason:'tool_use'})));
 vi.stubGlobal('fetch',fetch);
 const anthropic={...config,apiStyle:'anthropic' as const};
 const first=await callLLMText([{role:'user',content:'画图'}],anthropic,{tools,transportAttempts:1});
 expect(first.toolCalls).toEqual([call]);
 await callLLMText([first.assistantMessage!,{role:'tool',tool_call_id:'lookup-1',content:'{"items":[]}'}],anthropic,{tools,transportAttempts:1});
 const sent=JSON.parse(fetch.mock.calls[1][1].body);
 expect(sent.tools[0].input_schema).toEqual(tools[0].function.parameters);
 expect(sent.messages[0].content).toEqual(content);
 expect(sent.messages[1].content).toEqual([{type:'tool_result',tool_use_id:'lookup-1',content:'{"items":[]}'}]);
});
