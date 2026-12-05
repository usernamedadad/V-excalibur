import { generationFailure, generationStage, interruptionFailure, type GenerationFailure, type GenerationStage } from './diagnostics';

/** Observe terminal SSE events while returning the original bytes with backpressure. */
export function meteredStream(body:ReadableStream<Uint8Array>, signal:AbortSignal,
  settle:(outcome:'succeeded'|'failed'|'cancelled', detail?:GenerationFailure)=>Promise<void>) {
  const reader=body.getReader(), decoder=new TextDecoder();
  let buffer='', completed=false, failed=false, settled=false, cancelled=false;
  let stage:GenerationStage='generating', failure:GenerationFailure|undefined;
  const finish=async(outcome:'succeeded'|'failed'|'cancelled', detail?:GenerationFailure)=>{
    if (settled) return;settled=true;
    // Clients cancel their reader after a terminal event; keep that known result.
    if (failed) { outcome='failed';detail=failure; }
    else if (completed) { outcome='succeeded';detail=undefined; }
    else if (signal.aborted) { detail=interruptionFailure(signal,stage);outcome=detail.category==='timeout'?'failed':'cancelled'; }
    // The cost reservation already persists. A failed settlement cannot reopen an allowance.
    await (detail ? settle(outcome,detail) : settle(outcome)).catch(()=>{});
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const {done,value}=await reader.read();
        if (cancelled) return;
        if (done) {await finish(completed && !failed ? 'succeeded' : 'failed', failure || (!completed ? {category:'stream_interrupted',stage} : undefined));reader.releaseLock();controller.close();return;}
        buffer=(buffer+decoder.decode(value,{stream:true})).replaceAll('\r\n','\n');
        const frames=buffer.split('\n\n');buffer=frames.pop() || '';
        if (buffer.length>500_000) throw new Error('体验输出过大');
        for (const frame of frames) {
          const line=frame.split('\n').find(line=>line.startsWith('data:'))?.slice(5).trim();
          if (!line || line==='[DONE]') continue;
          const event=JSON.parse(line);
          stage=generationStage(event.stage,stage);
          if(event.type==='error') failure=generationFailure(event,stage);
          completed ||= event.type==='complete';failed ||= event.type==='error';
        }
        controller.enqueue(value);
      } catch(error) {
        await reader.cancel().catch(()=>{});await finish('failed',error instanceof SyntaxError ? {category:'invalid_stream',stage:'stream'} : {category:'stream_interrupted',stage});
        if (!cancelled) controller.error(error);
      }
    },
    async cancel() {cancelled=true;await reader.cancel().catch(()=>{});await finish('cancelled',{category:'cancelled',stage});},
  });
}
