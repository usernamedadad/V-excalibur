import { expect, it } from 'vitest';
import { consumeMermaidStream } from './mermaidStream';

const data = { mermaid_code: 'flowchart LR\nA[中文] --> B', title: '图', format: 'mermaid', direction: 'LR' };
const frames = (events: unknown[]) => events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('');
const read = (events: unknown[]) => consumeMermaidStream(new Response(frames(events), { headers: { 'content-type': 'text/event-stream' } }),
  new AbortController().signal, () => {});
it('handles UTF-8 and SSE split into individual bytes and publishes the terminal source', async () => {
  const bytes = new TextEncoder().encode(frames([{ type: 'started' }, { type: 'delta', text: 'flowchart LR\nA[中文] --> B' }, { type: 'complete', data }]));
  const stream = new ReadableStream({ start(controller) { bytes.forEach(byte => controller.enqueue(new Uint8Array([byte])));controller.close(); } });
  expect(await consumeMermaidStream(new Response(stream, { headers: { 'content-type': 'text/event-stream' } }), new AbortController().signal, () => {})).toEqual(data);
});
it.each([
  [{ type: 'delta', text: 'source' }],
  [{ type: 'started' }, { type: 'delta', text: 'partial' }],
  [{ type: 'started' }, { type: 'complete', data }],
  [{ type: 'started' }, { type: 'started' }],
  [{ type: 'started' }, { type: 'error', message: '失败' }],
].map(events => [events]))('never accepts a missing, empty, duplicate or out-of-order terminal result: %j', async events => {
  await expect(read(events)).rejects.toThrow();
});
it('returns the terminal diagram and closes the reader without waiting for socket EOF',async()=>{
  let cancelled=false;
  const source=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode(frames([
    {type:'started'},{type:'delta',text:data.mermaid_code},{type:'complete',data},
  ])));},cancel(){cancelled=true;}});
  expect(await consumeMermaidStream(new Response(source,{headers:{'content-type':'text/event-stream'}}),new AbortController().signal,()=>{})).toEqual(data);
  expect(cancelled).toBe(true);
});
it('rejects an ordinary JSON response rather than pretending it is a stream', async () => {
  await expect(consumeMermaidStream(new Response('{}', { headers: { 'content-type': 'application/json' } }), new AbortController().signal, () => {})).rejects.toThrow('流式');
});
