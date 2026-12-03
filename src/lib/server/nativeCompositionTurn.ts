import {callLLMStream,type LLMMessage,type LLMTextResult} from './aiService';
import {readSse} from '@/lib/excalidraw/native/sse';
import {parseModelToolCalls,type ModelToolCall} from './modelTools';
import {recordExperienceUsage} from './experience/modelPolicy';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';

/** Planning uses the same streaming transport as drawing. Tool arguments remain
 * internal; only the model's short composition explanation is shown in chat. */
export async function streamCompositionTurn(messages:LLMMessage[],config:Parameters<typeof callLLMStream>[1],
  options:Parameters<typeof callLLMStream>[2],send?:(event:NativeEvent)=>void):Promise<LLMTextResult>{
  const stream=await callLLMStream(messages,config,options),calls=new Map<number,ModelToolCall>();
  let content='',reasoning='',finish:string|null=null,providerContent:unknown[]|undefined,noted=0,started=false;
  try{
    for await(const raw of readSse(stream,options?.signal)){
      if(raw==='[DONE]')continue;
      const value=JSON.parse(raw),choice=value.choices?.[0],delta=choice?.delta;
      await recordExperienceUsage(value.usage);
      if(value.error)throw Error('模型服务未完成构图规划');
      if(choice?.finish_reason)finish=choice.finish_reason;
      if(['length','max_tokens','content_filter'].includes(finish||''))throw Error('构图规划未完整输出，请减少本次图表内容后重试');
      if(value.providerContent)providerContent=value.providerContent;
      const parts=delta?.tool_calls||[],text=typeof delta?.content==='string'?delta.content:'';
      if(!started&&(text||parts.length)){started=true;send?.({type:'first-token',at:Date.now()});}
      if(typeof delta?.reasoning_content==='string'){
        reasoning+=delta.reasoning_content;
        if(reasoning.length>2_000_000)throw Error('模型思考输出过大');
        send?.({type:'reasoning-delta',text:delta.reasoning_content});
      }
      for(const part of parts){
        if(!Number.isInteger(part.index)||part.index<0||part.index>7)throw Error('模型工具调用索引无效');
        const call=calls.get(part.index)||{id:'',type:'function',function:{name:'',arguments:''}};
        if(part.id)call.id=part.id;
        call.function.name+=part.function?.name||'';call.function.arguments+=part.function?.arguments||'';
        if(call.function.arguments.length>300_000)throw Error('构图规划过大');
        calls.set(part.index,call);
      }
      if(!text)continue;
      content+=text;if(content.length>300_000)throw Error('构图规划过大');
      // Providers that omit tool calling may return the plan as JSON. Do not
      // accidentally expose its transport fields as an assistant explanation.
      if(!content.trimStart().match(/^[{\[`]/)&&noted<1200){
        const part=text.slice(0,1200-noted);noted+=part.length;
        send?.({type:'note-delta',text:part});
      }
    }
    if(!finish)throw Error('构图规划连接提前结束，原画布已保留');
    const toolCalls=calls.size?parseModelToolCalls([...calls.values()]):undefined;
    return {content,finishReason:finish,toolCalls,assistantMessage:{role:'assistant',content,
      ...(reasoning?{reasoning_content:reasoning}:{}),...(toolCalls?{tool_calls:toolCalls}:{}),...(providerContent?{providerContent}:{})}};
  }finally{
    // readSse releases its reader on exceptions; cancel any remaining response.
    if(!stream.locked)await stream.cancel().catch(()=>{});
  }
}
