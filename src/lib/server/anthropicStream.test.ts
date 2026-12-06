import {expect,it} from 'vitest';
import {normalizeAnthropicStream} from './anthropicStream';
import {readSse} from '@/lib/excalidraw/native/sse';
it('propagates message_stop as terminal and cancels the still-open provider stream',async()=>{
  let cancelled=false;
  const source=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode(
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n'
    +'event: message_stop\ndata: {"type":"message_stop"}\n\n'));},cancel(){cancelled=true;}});
  const frames=[];for await(const value of readSse(normalizeAnthropicStream(source)))frames.push(value);
  expect(JSON.parse(frames[0]).choices[0].finish_reason).toBe('end_turn');expect(frames.at(-1)).toBe('[DONE]');
  await Promise.resolve();expect(cancelled).toBe(true);
});

it('normalizes fragmented tool JSON, signed thinking and cached token usage without losing native blocks',async()=>{
  const input={queries:['文档数据库']};
  const events=[{type:'message_start',message:{usage:{input_tokens:10,cache_creation_input_tokens:20,cache_read_input_tokens:30}}},
    {type:'content_block_start',index:0,content_block:{type:'thinking',thinking:''}},
    {type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'look up'}},
    {type:'content_block_delta',index:0,delta:{type:'signature_delta',signature:'signature'}},
    {type:'content_block_stop',index:0},
    {type:'content_block_start',index:1,content_block:{type:'tool_use',id:'call-1',name:'search_library',input:{}}},
    {type:'content_block_delta',index:1,delta:{type:'input_json_delta',partial_json:'{"queries":['}},
    {type:'content_block_delta',index:1,delta:{type:'input_json_delta',partial_json:'"文档数据库"]}'}},
    {type:'content_block_stop',index:1},{type:'message_delta',delta:{stop_reason:'tool_use'},usage:{output_tokens:9}}];
  const raw=events.map(event=>`event: ${event.type}\r\ndata: ${JSON.stringify(event)}\r\n\r\n`).join('');
  const bytes=new TextEncoder().encode(raw);
  const source=new ReadableStream<Uint8Array>({start(controller){for(let i=0;i<bytes.length;i+=3)controller.enqueue(bytes.slice(i,i+3));controller.close();}});
  const normalized=[];for await(const frame of readSse(normalizeAnthropicStream(source)))normalized.push(JSON.parse(frame));
  expect(normalized.at(-1)).toMatchObject({usage:{prompt_tokens:60,completion_tokens:9},providerContent:[
    {type:'thinking',thinking:'look up',signature:'signature'},{type:'tool_use',id:'call-1',name:'search_library',input}]});
  expect(normalized.flatMap(event=>event.choices[0].delta.tool_calls||[]).map(call=>call.function.arguments).join('')).toBe(JSON.stringify(input));
});

it('cancels a pending upstream read when the normalized stream is cancelled',async()=>{
  let cancelled=false;
  const source=new ReadableStream<Uint8Array>({cancel(){cancelled=true;}});
  const stream=normalizeAnthropicStream(source);
  await Promise.resolve();await stream.cancel();expect(cancelled).toBe(true);
});
