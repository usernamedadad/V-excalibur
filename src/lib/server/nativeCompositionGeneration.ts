import {callLLMStream} from './aiService';
import type {LLMRuntimeConfig} from './requestModelConfig';
import type {DesignLibraryItem} from '@/lib/excalidraw/library/metadata';
import {completeStockDepictions,compositionMaterials,compositionMaterialContext,exactCompositionMaterial} from '@/lib/excalidraw/composition/materials';
import {SubjectSketchDecoder,subjectSketch} from '@/lib/excalidraw/composition/sketches';
import type {NativeEvent,NativeTiming} from '@/lib/excalidraw/native/protocol';
import {readSse} from '@/lib/excalidraw/native/sse';
import {recordExperienceUsage} from './experience/modelPolicy';
import {nativeGenerationTimeoutMs,type ReasoningEffort} from '@/lib/shared/reasoning';
import {compositionSketchPrompt} from './nativeCompositionPrompts';
import {nativeCompositionResponseFormat} from './nativeCompositionResponseFormat';
import {outputTokenBudget} from './outputTokenBudget';
import {compositionStyles} from '@/lib/excalidraw/composition/styles';
import {compositionDrawingContext,type CompositionRequestContext} from './nativeCompositionContext';
import {planNativeComposition} from './nativeCompositionPlanner';
import {materialScopeText} from '@/lib/excalidraw/library/materialScopeText';
import {subjectArtworkSize} from '@/lib/excalidraw/composition/artwork';

class SketchOutputError extends Error {}

function sketchIssue(error:unknown){
  const issue=error&&typeof error==='object'&&'issues' in error&&Array.isArray(error.issues)?error.issues[0]:undefined;
  return issue?`${issue.path.join('.')||'图案'}：${issue.message}`:error instanceof Error?error.message:'图案格式无效';
}

/** Meaning is established once. Subsequent output can only fill the planned
 * subjects with local artwork; it cannot move nodes or change the graph. */
export async function streamNativeComposition(prompt:string,config:LLMRuntimeConfig,library:DesignLibraryItem[],
  reasoningEffort:ReasoningEffort,signal:AbortSignal,timing:NativeTiming,send:(event:NativeEvent)=>void,context:CompositionRequestContext={}){
  send({type:'validation-status',stage:'expression'});
  const materialPrompt=materialScopeText(context.intentPrompt||prompt);
  let explanation='';
  const planned=await planNativeComposition(prompt,config,library,reasoningEffort,signal,{...context,onPlanningEvent:event=>{
    if(event.type==='note-delta')explanation=(explanation+event.text).slice(0,1200);
    if(event.type==='first-token'){
      if(timing.firstTokenAt)return;
      timing.firstTokenAt=event.at;
    }
    send(event);
  }});
  const plan=completeStockDepictions(planned,library,materialPrompt);
  const summary=explanation.trim()||`${plan.direction==='row'?'从左到右':'从上到下'}组织${plan.groups.filter(g=>g.role==='scope').map(g=>g.title).filter(Boolean).join('、')||plan.subjects.filter(s=>!s.ownerId).slice(0,5).map(s=>s.name).join('、')}，用箭头连接实际的调用与数据关系。`;
  send({type:'record',record:{type:'note',text:summary.slice(0,1200)}});
  const materials=compositionMaterials(plan,library,prompt,materialPrompt),subjects=new Map(plan.subjects.map(s=>[s.id,s]));
  const styles=compositionStyles(plan);
  const compositionContext=compositionDrawingContext(plan,styles);
  const allowed=new Map([...materials].map(([id,items])=>[id,items.map(i=>i.libraryItemId)]));
  const dimensions=new Map(library.map(item=>[item.libraryItemId,{width:item.width,height:item.height}]));
  send({type:'composition',plan});
  send({type:'validation-status',stage:'expression',state:'ready'});
  send({type:'record',record:{type:'action',action:'create'}});
  const required=plan.subjects.filter(s=>s.depiction.object),accepted=new Set<string>();let correction='';
  const diagnostics:Array<{subject?:string;message:string}>=[];
  const previewed=new Map<string,Map<string,string>>();
  const publish=(sketch:{subjectId:string;elements:import('@/lib/excalidraw/native/protocol').NativeSkeleton[]})=>{
    const prior=previewed.get(sketch.subjectId)||new Map<string,string>();
    const next=new Map(sketch.elements.map(e=>[e.id,JSON.stringify(e)]));
    const removed=[...prior.keys()].filter(id=>!next.has(id));
    const changed=sketch.elements.filter(e=>prior.get(e.id)!==next.get(e.id));
    if(removed.length)send({type:'record',record:{type:'remove',ids:removed}});
    if(changed.length)send({type:'record',record:{type:'upsert',elements:changed}});
    previewed.set(sketch.subjectId,next);
  };
  for(const subject of required){
    const item=exactCompositionMaterial(subject,materials.get(subject.id)||[],materialPrompt);if(!item)continue;
    const sketch=subjectSketch({id:subject.id,elements:[{id:'stock',type:'library',libraryItemId:item.libraryItemId,
      x:0,y:0,width:item.width,height:item.height}]},subjects,allowed,dimensions);
    publish(sketch);accepted.add(subject.id);
  }
  for(let attempt=0;attempt<2;attempt++){
    const pending=required.filter(s=>!accepted.has(s.id));if(!pending.length)break;
    const messages=[{role:'system',content:compositionSketchPrompt},{role:'user',content:JSON.stringify({
      request:prompt,ink:plan.ink,accent:plan.accent,compositionContext,
      subjects:pending.map(s=>({...s,style:styles.get(s.id),artworkArea:subjectArtworkSize(s.presentation),availableLibraryItems:materials.get(s.id)?.map(item=>compositionMaterialContext(s,item))})),
      ...(attempt?{correction:`${correction}。只补待画主体，已经绘制的完整主体由程序保留，不返回或重画它们。`}:{}),
    })}];
    const current=new AbortController(),abort=()=>current.abort();signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
    try{
      const stream=await callLLMStream(messages,config,{signal:current.signal,reasoningEffort,
        maxTokens:outputTokenBudget({modelId:config.modelId,ceiling:config.maxTokens,inputChars:0,requested:16000}),
        useProviderOutputLimit:true,timeoutMs:nativeGenerationTimeoutMs(reasoningEffort),includeUsage:true,
        responseFormat:nativeCompositionResponseFormat(config,'sketch')});
      const decoder=new SubjectSketchDecoder(),issues:string[]=[];let finished=false,reasoningChars=0,previewAt=0;
      const accept=(packets:unknown[])=>{
        for(const packet of packets){
          const id=packet&&typeof packet==='object'&&'id' in packet&&typeof packet.id==='string'?packet.id:'';
          try{
            if(subjects.has(id)&&!pending.some(subject=>subject.id===id))continue;
            const sketch=subjectSketch(packet,subjects,allowed,dimensions);
            if(accepted.has(sketch.subjectId))throw Error('不能重复覆盖已完成的主体图案');
            publish(sketch);
            accepted.add(sketch.subjectId);
          }catch(error){
            const message=sketchIssue(error);
            issues.push(`${subjects.get(id)?.name||id||'未知主体'}：${message}`);
            if(diagnostics.length<60)diagnostics.push({subject:id,message:message.slice(0,1600)});
          }
        }
      };
      const decode=(text:string,final=false)=>{
        try{
          accept(decoder.feed(text,final));
          if(final||Date.now()-previewAt<200)return;
          previewAt=Date.now();
          const packet=decoder.preview();if(!packet)return;
          try{
            const sketch=subjectSketch(packet,subjects,allowed,dimensions);
            if(!accepted.has(sketch.subjectId)&&pending.some(s=>s.id===sketch.subjectId))publish(sketch);
          }catch{/* Only complete, valid primitives reach a preview; final packets are checked above. */}
        }catch(error){throw new SketchOutputError(sketchIssue(error));}
      };
      for await(const raw of readSse(stream,current.signal)){
        if(raw==='[DONE]')continue;
        const value=JSON.parse(raw),choice=value.choices?.[0];await recordExperienceUsage(value.usage);
        if(value.error)throw Error('图案生成服务返回错误');
        if(choice?.finish_reason==='content_filter')throw Error('模型服务未完成图案输出');
        if(['length','max_tokens'].includes(choice?.finish_reason))throw new SketchOutputError('主体图案输出被截断');
        if(['stop','end_turn'].includes(choice?.finish_reason))finished=true;
        const reasoning=choice?.delta?.reasoning_content;
        if(typeof reasoning==='string'&&reasoningChars<60000){send({type:'reasoning-delta',text:reasoning.slice(0,60000-reasoningChars)});reasoningChars+=reasoning.length;}
        const text=choice?.delta?.content;if(typeof text!=='string'||!text)continue;
        send({type:'source-delta',text});
        if(!timing.firstTokenAt){timing.firstTokenAt=Date.now();send({type:'first-token',at:timing.firstTokenAt});}
        decode(text);
      }
      if(!finished)throw new SketchOutputError('主体图案连接提前结束');
      decode('',true);
      const missing=pending.filter(s=>!accepted.has(s.id));
      if(missing.length)throw new SketchOutputError([...issues,`还需要绘制：${missing.map(s=>s.name).join('、')}`].join('\n'));
    }catch(error){
      signal.throwIfAborted();
      if(error instanceof Error&&'status' in error&&[401,403,429].includes(Number(error.status)))throw error;
      if(attempt){if(error instanceof SketchOutputError)break;throw error;}
      correction=error instanceof Error?error.message.slice(0,2000):'主体图案格式不完整';
      send({type:'validation-status',stage:'content'});
    }finally{current.abort();signal.removeEventListener('abort',abort);}
  }
  const missing=required.filter(s=>!accepted.has(s.id));
  if(missing.length){
    for(const subject of missing){
      const ids=[...previewed.get(subject.id)?.keys()||[]];if(ids.length)send({type:'record',record:{type:'remove',ids}});
    }
    // Keep the planned graph and its reserved artwork slots. Changing every
    // incomplete illustration to another card layout would move the whole
    // drawing at completion, despite a stable streamed composition.
  }
  send({type:'record',record:{type:'finish',title:plan.title||'架构图'}});
  timing.completedAt=Date.now();send({type:'complete',title:plan.title||'架构图',timing,
    ...(diagnostics.length?{diagnostics}:{}),
    ...(missing.length?{warnings:[`以下节点保留名称与关系，局部图案未完成：${missing.map(s=>s.name).join('、')}`]}:{})});
}
