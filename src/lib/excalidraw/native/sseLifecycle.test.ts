import { expect, it } from 'vitest';
import { readSse } from './sse';

it('treats DONE as terminal even when the upstream leaves its socket open',async()=>{
  let cancelled=false;
  const source=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('data: {"ok":true}\n\ndata: [DONE]\n\n'));},cancel(){cancelled=true;}});
  const frames=[];for await(const value of readSse(source))frames.push(value);
  expect(frames).toEqual(['{"ok":true}','[DONE]']);expect(cancelled).toBe(true);
});

it('does not treat DONE text inside JSON or comments as termination',async()=>{
  const frames=[];for await(const value of readSse(new Response(': [DONE]\n\ndata: {"text":"[DONE]"}\n\ndata: last\n\n').body!))frames.push(value);
  expect(frames).toEqual(['{"text":"[DONE]"}','last']);
});
