/** Keep tool inputs and signed thinking blocks intact for the next tool turn. */
export function normalizeAnthropicStream(body:ReadableStream<Uint8Array>){
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  let buffer='',ended=false;
  const blocks:Record<string,unknown>[]=[];
  const inputs=new Map<number,string>();
  let inputTokens=0;
  function emit(frame:string,controller:TransformStreamDefaultController<Uint8Array>){
    if(ended)return;
    const lines=frame.split('\n');
    const data=lines.filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
    if(!data)return;
    if(data.trim()==='[DONE]'){ended=true;controller.enqueue(encoder.encode('data: [DONE]\n\n'));controller.terminate();return;}
    const value=JSON.parse(data);
    value.type ||= lines.find(line=>line.startsWith('event:'))?.slice(6).trim();
    if(value.type==='message_stop'){ended=true;controller.enqueue(encoder.encode('data: [DONE]\n\n'));controller.terminate();return;}
    for(const event of events(value))controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  }
  return body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk,controller){
      buffer=(buffer+decoder.decode(chunk,{stream:true})).replaceAll('\r\n','\n');
      if(buffer.length>3_000_000)throw Error('模型流式响应过大');
      const frames=buffer.split('\n\n');buffer=frames.pop()||'';
      for(const frame of frames)emit(frame,controller);
    },
    flush(controller){buffer+=decoder.decode();if(buffer.trim())emit(buffer,controller);},
  }));
  function* events(value:Record<string,any>){
    const delta=value.delta;
    if(value.type==='error')throw Error('Anthropic stream failed');
    if(value.type==='message_start'){
      const usage=value.message?.usage;
      inputTokens=(usage?.input_tokens||0)+(usage?.cache_creation_input_tokens||0)+(usage?.cache_read_input_tokens||0);
    }
    if(value.type==='content_block_start'){
      blocks[value.index]={...value.content_block};
      if(value.content_block.type==='tool_use'){
        inputs.set(value.index,'');
        yield {choices:[{delta:{tool_calls:[{index:value.index,id:value.content_block.id,type:'function',
          function:{name:value.content_block.name,arguments:''}}]}}]};
      }
    }
    if(value.type==='content_block_delta'){
      const block=blocks[value.index];
      if(delta?.type==='text_delta'){
        if(block)block.text=String(block.text||'')+delta.text;
        yield {choices:[{delta:{content:delta.text}}]};
      }
      if(delta?.type==='thinking_delta'){
        if(block)block.thinking=String(block.thinking||'')+delta.thinking;
        yield {choices:[{delta:{reasoning_content:delta.thinking}}]};
      }
      if(block&&delta?.type==='signature_delta')block.signature=String(block.signature||'')+delta.signature;
      if(delta?.type==='input_json_delta'){
        const text=(inputs.get(value.index)||'')+delta.partial_json;
        if(text.length>300_000)throw Error('模型工具参数过大');
        inputs.set(value.index,text);
        yield {choices:[{delta:{tool_calls:[{index:value.index,function:{arguments:delta.partial_json}}]}}]};
      }
    }
    if(value.type==='content_block_stop'&&inputs.has(value.index)){
      const input=inputs.get(value.index);
      if(input)blocks[value.index].input=JSON.parse(input);
    }
    if(value.type==='content_block_stop'&&['thinking','redacted_thinking'].includes(String(blocks[value.index]?.type)))
      yield {choices:[{delta:{}}],providerContent:blocks.filter(Boolean)};
    if(value.type==='message_delta')yield {
      choices:[{delta:{},finish_reason:delta?.stop_reason}],
      providerContent:blocks.filter(Boolean),
      ...(value.usage?{usage:{prompt_tokens:inputTokens,completion_tokens:value.usage.output_tokens||0}}:{}),
    };
  }
}
