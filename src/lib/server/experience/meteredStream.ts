/** Observe terminal SSE events while returning the original bytes with backpressure. */
export function meteredStream(body:ReadableStream<Uint8Array>, signal:AbortSignal,
  settle:(outcome:'succeeded'|'failed'|'cancelled')=>Promise<void>) {
  const reader=body.getReader(), decoder=new TextDecoder();
  let buffer='', completed=false, failed=false, settled=false, cancelled=false;
  const finish=async(outcome:'succeeded'|'failed'|'cancelled')=>{
    if (settled) return;settled=true;
    // The cost reservation already persists. A failed settlement cannot reopen an allowance.
    await settle(outcome).catch(()=>{});
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const {done,value}=await reader.read();
        if (cancelled) return;
        if (done) {await finish(signal.aborted ? 'cancelled' : completed && !failed ? 'succeeded' : 'failed');reader.releaseLock();controller.close();return;}
        buffer=(buffer+decoder.decode(value,{stream:true})).replaceAll('\r\n','\n');
        const frames=buffer.split('\n\n');buffer=frames.pop() || '';
        if (buffer.length>500_000) throw new Error('体验输出过大');
        for (const frame of frames) {
          const line=frame.split('\n').find(line=>line.startsWith('data:'))?.slice(5).trim();
          if (!line || line==='[DONE]') continue;
          const event=JSON.parse(line);
          completed ||= event.type==='complete';failed ||= event.type==='error';
        }
        controller.enqueue(value);
      } catch(error) {
        await reader.cancel().catch(()=>{});await finish(signal.aborted ? 'cancelled' : 'failed');
        if (!cancelled) controller.error(error);
      }
    },
    async cancel() {cancelled=true;await reader.cancel().catch(()=>{});await finish('cancelled');},
  });
}
