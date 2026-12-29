import {sseData} from '@/lib/excalidraw/native/sse';
import { generationFailure, generationStage, interruptionFailure, type GenerationFailure, type GenerationStage } from './diagnostics';

/** Observe terminal SSE events while returning the original bytes with backpressure. */
export function meteredStream(body:ReadableStream<Uint8Array>, signal:AbortSignal,
  settle:(outcome:'succeeded'|'failed'|'cancelled', detail?:GenerationFailure)=>Promise<void>, acceptsReply=false) {
  const reader=body.getReader(), decoder=new TextDecoder();
  let buffer='', completed=false, failed=false, settled=false, cancelled=false, resets=0;
  let stage:GenerationStage='generating', failure:GenerationFailure|undefined;
  const observe=(frame:string)=>{
    const data=sseData(frame).trim();
    if(!data || data==='[DONE]')return;
    const event=JSON.parse(data);
    stage=generationStage(event.stage,stage);
    if(event.type==='generation-reset')resets++;
    if(event.type==='error'){failed=true;failure={...generationFailure(event,stage),...(resets?{resets}:{})};}
    if(event.type==='complete' || (acceptsReply && event.type==='reply' &&
        typeof event.text==='string' && event.text.trim()))completed=true;
  };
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
        if (done) {
          buffer+=decoder.decode();
          if(buffer.trim())observe(buffer.replaceAll('\r\n','\n'));
          await finish(completed && !failed ? 'succeeded' : 'failed', failure || (!completed ? {category:'stream_interrupted',stage,termination:'response_eof'} : undefined));reader.releaseLock();controller.close();return;
        }
        buffer=(buffer+decoder.decode(value,{stream:true})).replaceAll('\r\n','\n');
        const frames=buffer.split('\n\n');buffer=frames.pop() || '';
        if (buffer.length>500_000) throw new Error('体验输出过大');
        frames.forEach(observe);
        controller.enqueue(value);
      } catch(error) {
        await reader.cancel().catch(()=>{});await finish('failed',error instanceof SyntaxError ? {category:'invalid_stream',stage:'stream'} : {category:'stream_interrupted',stage});
        if (!cancelled) controller.error(error);
      }
    },
    async cancel() {cancelled=true;await reader.cancel().catch(()=>{});await finish('cancelled',{category:'cancelled',stage});},
  });
}
