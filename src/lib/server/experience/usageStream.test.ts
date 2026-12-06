import {expect,it,vi} from 'vitest';
import {observeExperienceUsageStream} from './usageStream';
const usage={prompt_tokens:1000,completion_tokens:100};
const event=(value:unknown)=>`data: ${typeof value==='string'?value:JSON.stringify(value)}\n\n`;
async function run(frames:unknown[],fragmented=true){
  const complete=vi.fn(async()=>{}),bytes=new TextEncoder().encode(frames.map(event).join(''));
  const source=new ReadableStream<Uint8Array>({start(c){if(fragmented){for(const byte of bytes)c.enqueue(new Uint8Array([byte]));}else c.enqueue(bytes);c.close();}});
  const actual=await new Response(observeExperienceUsageStream(source,complete)).text();
  expect(actual).toBe(new TextDecoder().decode(bytes));return complete;
}
it('settles one terminal receipt even without a finish reason when DONE is explicit',async()=>{
  const complete=await run([{choices:[],usage},'[DONE]']);expect(complete).toHaveBeenCalledExactlyOnceWith(usage);
});
it('rejects regressing samples and ignores everything after the first DONE regardless of chunking',async()=>{
  for(const fragmented of [true,false]){
    expect(await run([{choices:[{delta:{content:'first'}}],usage:{prompt_tokens:1000,completion_tokens:900}},
      {choices:[],usage},'[DONE]'],fragmented)).not.toHaveBeenCalled();
    expect(await run(['[DONE]',{choices:[],usage},'[DONE]'],fragmented)).not.toHaveBeenCalled();
  }
});
it('accepts complete usage on a finish frame and clean EOF',async()=>{
  expect(await run([{choices:[{delta:{},finish_reason:'length'}],usage}])).toHaveBeenCalledExactlyOnceWith(usage);
});
it('retains reserves for partial samples, premature EOF and later business output',async()=>{
  const content={choices:[{delta:{content:'more'}}]};
  for(const frames of [[{choices:[{delta:{content:'first'}}],usage},content,'[DONE]'],
    [{choices:[],usage}], [{choices:[],usage},content,'[DONE]']])expect(await run(frames)).not.toHaveBeenCalled();
});
it('never releases a reservation on downstream cancellation or a broken source',async()=>{
  const complete=vi.fn(async()=>{});
  const source=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode(event({choices:[],usage})));},cancel(){}});
  const reader=observeExperienceUsageStream(source,complete).getReader();await reader.read();await reader.cancel();
  expect(complete).not.toHaveBeenCalled();
  const broken=new ReadableStream<Uint8Array>({start(c){c.error(Error('broken'));}});
  await expect(new Response(observeExperienceUsageStream(broken,complete)).text()).rejects.toThrow('broken');
  expect(complete).not.toHaveBeenCalled();
});
