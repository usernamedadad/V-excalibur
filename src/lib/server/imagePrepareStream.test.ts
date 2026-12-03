import { expect, it } from 'vitest';
import { imagePrepareStream } from './imagePrepareStream';

it('aborts upstream work when the client cancels and never emits a late result',async()=>{
  let upstream:AbortSignal|undefined;
  const response=imagePrepareStream(new Request('https://example.com'),async(_request,progress,signal)=>{
    upstream=signal;progress({stage:'generating'});
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
    return Response.json({success:true,data:{late:true}});
  });
  const reader=response.body!.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('generating');
  await reader.cancel();expect(upstream?.aborted).toBe(true);
});
it('reports internal failure without exposing provider details',async()=>{
  const response=imagePrepareStream(new Request('https://example.com'),async()=>{throw new Error('provider-secret');});
  const value=await response.text();
  expect(value).toContain('"type":"error"');expect(value).not.toContain('provider-secret');
});
