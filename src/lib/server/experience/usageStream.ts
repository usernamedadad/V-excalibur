/** Observe billing receipts without changing response bytes or draining cancelled calls. */
export function observeExperienceUsageStream(body:ReadableStream<Uint8Array>,complete:(usage:unknown)=>Promise<void>) {
  const decoder=new TextDecoder();let buffer='',receipt:unknown,finished=false,settled=false,ended=false,invalid=false;
  let promptHigh=0,completionHigh=0;
  const settle=async()=>{if(!invalid&&!settled&&receipt){settled=true;await complete(receipt);}};
  const frame=async(text:string)=>{
    if(ended)return;
    const data=text.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
    if(data.trim()==='[DONE]'){ended=true;await settle();return;}
    if(!data)return;
    let value;try{value=JSON.parse(data);}catch{invalid=true;return;}
    const choices=value.choices;
    if(!Array.isArray(choices)){invalid=true;return;}
    if(choices.some(choice=>choice.delta?.content||choice.delta?.reasoning_content||choice.delta?.tool_calls?.length))receipt=undefined;
    const terminal=choices.some(choice=>typeof choice.finish_reason==='string'&&choice.finish_reason);
    finished ||= terminal;
    if(value.usage){
      const {prompt_tokens:prompt,completion_tokens:completion}=value.usage;
      if(typeof prompt!=='number'||typeof completion!=='number'||!Number.isSafeInteger(prompt)||!Number.isSafeInteger(completion)
        ||prompt<promptHigh||completion<completionHigh)invalid=true;
      else{promptHigh=prompt;completionHigh=completion;}
    }
    // A sample in an ordinary content frame is not a final billing receipt.
    if(value.usage&&(choices.length===0||terminal))receipt=value.usage;
    if(value.error)invalid=true;
  };
  const consume=async(final=false)=>{
    buffer=buffer.replaceAll('\r\n','\n');
    const frames=buffer.split('\n\n');buffer=frames.pop()||'';
    if(final&&buffer.trim()){frames.push(buffer);buffer='';}
    if(buffer.length>3_000_000){buffer='';receipt=undefined;}
    for(const text of frames)await frame(text);
  };
  return body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    async transform(chunk,controller){buffer+=decoder.decode(chunk,{stream:true});await consume();controller.enqueue(chunk);},
    async flush(){buffer+=decoder.decode();await consume(true);if(finished)await settle();},
  }));
}
