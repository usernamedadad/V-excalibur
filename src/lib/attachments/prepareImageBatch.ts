import {resolveHomeAttachments} from '../resolveHomeAttachments';
import {modelFetch} from '../modelConfig';
import {mergeAttachmentScene} from '../local/mergeAttachmentScene';
import {prepareAutoImage,prepareNativeDiagram,type AutoImageResponse} from './prepareAutoImage';
import type {AttachmentTask} from './task';
import {consumeMermaidStream} from '../mermaidStream';
import type {ImageWorkflowOptions} from '../shared/imageWorkflow';
import {appendSelectedInstruction} from '../savedInstructions';

/** Prepare the complete batch before any existing scene or new project is written. */
export async function prepareImageBatch(task:Extract<AttachmentTask,{kind:'auto_image'}>,signal:AbortSignal,options:ImageWorkflowOptions = {}) {
  const references=await resolveHomeAttachments(task.references || [],signal);
  const referenceText=references.contextSources.map(source=>`${source.name}:\n${source.content}`).join('\n');
  const preparedList:AutoImageResponse[]=[];
  const images=task.items || [task.item];
  for(const [index,item] of images.entries()) {
    signal.throwIfAborted();
    const onProgress:ImageWorkflowOptions['onProgress']=value=>options.onProgress?.({...value,index:index+1,total:images.length});
    onProgress({stage:'reading'});
    preparedList.push(await prepareAutoImage({...task,item,items:undefined},signal,{...options,onProgress}));
  }
  signal.throwIfAborted();
  let prepared=preparedList[0];
  options.onProgress?.({stage:'assembling'});
  if((preparedList.length>1 || referenceText) && preparedList.every(result=>result.kind==='diagram') && task.mode==='mermaid') {
    const reference=`\n${referenceText}\n${preparedList.map((result,index)=>result.kind==='diagram' ? `图片 ${index+1}:\n${result.mermaid_code}` : '').join('\n')}`;
    const response=await modelFetch('/api/mermaid/stream',{method:'POST',headers:{'Content-Type':'application/json'},signal,
      body:JSON.stringify({reasoningEffort:options.reasoningEffort || 'default',prompt:appendSelectedInstruction(`依据以下图片及资料的实际内容整理成一张图，不虚构资料中没有的关系。用户要求：${task.prompt}`,options.drawingInstruction,50000-reference.length)+reference})});
    if(!response.ok) throw new Error('多张图片的结构整理未完成，附件已保留');
    const result=await consumeMermaidStream(response,signal,()=>{});
    prepared={kind:'diagram',mermaid_code:result.mermaid_code,summary:'已识别多张图片的图表结构'};
  } else if(preparedList.length>1 || referenceText) {
    let scene={};
    for(const result of preparedList) {
      const native=result.kind==='diagram' ? await prepareNativeDiagram(result.mermaid_code,task.prompt,signal,options) : result;
      scene=mergeAttachmentScene(scene,native.scene);
    }
    if(referenceText) {
      const documentScene=await prepareNativeDiagram(referenceText,task.prompt,signal,options);
      scene=mergeAttachmentScene(scene,documentScene.scene);
    }
    prepared={kind:'native_scene',scene,summary:`已将 ${preparedList.length} 张图片重绘为可编辑图形。${referenceText ? '资料内容已整理为图表。' : ''}`};
  }
  signal.throwIfAborted();
  return {prepared,references};
}
