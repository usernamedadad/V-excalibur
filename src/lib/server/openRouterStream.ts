/** OpenRouter names the reasoning delta `reasoning`; our drawing protocol uses
 * reasoning_content. Keep content, tools, usage and provider errors unchanged. */
export function normalizeOpenRouterStream(body:ReadableStream<Uint8Array>) {
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  let buffer='';
  const emit=(frame:string,controller:TransformStreamDefaultController<Uint8Array>)=>{
    const data=frame.split('\n').filter(line=>line.startsWith('data:'))
      .map(line=>line.slice(5).trimStart()).join('\n');
    if (!data) return;
    if (data==='[DONE]') {controller.enqueue(encoder.encode('data: [DONE]\n\n'));return;}
    const value=JSON.parse(data);
    for (const choice of value.choices || []) {
      const delta=choice.delta;
      if (delta && typeof delta.reasoning==='string' && typeof delta.reasoning_content!=='string') {
        delta.reasoning_content=delta.reasoning;
      }
    }
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`));
  };
  return body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk,controller) {
      buffer=(buffer+decoder.decode(chunk,{stream:true})).replaceAll('\r\n','\n');
      if (buffer.length>3_000_000) throw new Error('模型流式响应过大');
      const frames=buffer.split('\n\n');buffer=frames.pop() || '';
      for (const frame of frames) emit(frame,controller);
    },
    flush(controller) {buffer+=decoder.decode();if(buffer.trim())emit(buffer,controller);},
  }));
}
