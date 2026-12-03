import { attachmentJson } from './run';
import type { AttachmentTask } from './task';
import type { PreparedImage } from './destination';
import { modelFetch } from '../modelConfig';
import { availableLibraryItems } from '../excalidraw/library/personal';
import { readSse } from '../excalidraw/native/sse';
import { NativeDesign } from '../excalidraw/native/design';
import { NativeSceneConverter } from '../excalidraw/native/convert';
import { recordSchema, type NativeEvent } from '../excalidraw/native/protocol';
import type { ImageWorkflowOptions } from '../shared/imageWorkflow';
import { appendSelectedInstruction } from '../savedInstructions';
export type AutoImageResponse = PreparedImage | {kind:'diagram';mermaid_code:string;summary:string};
export async function prepareAutoImage(task: Extract<AttachmentTask,{kind:'auto_image'}>, signal:AbortSignal, options:ImageWorkflowOptions = {}) {
  const form = new FormData();
  form.append('file',task.item.file!); form.append('prompt',appendSelectedInstruction(task.prompt,options.drawingInstruction,20_000));
  form.append('mode',task.mode);
  form.append('reasoningEffort',options.reasoningEffort || 'default');
  const result = await attachmentJson<AutoImageResponse | {kind:'native_skeleton';records:unknown[];summary:string}>('/api/visual/prepare',
    {method:'POST',headers:{Accept:'text/event-stream'},body:form},signal,options.onProgress);
  if (result.kind === 'native_skeleton') {
    const design = new NativeDesign([],[],[]);
    result.records.forEach(record=>design.accept(recordSchema.parse(record)));design.assertComplete();
    signal.throwIfAborted();
    return {kind:'native_scene',scene:{elements:await new NativeSceneConverter(design).render(true)},summary:result.summary} as const;
  }
  return result;
}
export async function prepareNativeDiagram(code:string,prompt:string,signal:AbortSignal, options:ImageWorkflowOptions = {}):Promise<PreparedImage> {
  const library = await availableLibraryItems(`${prompt}\n${options.drawingInstruction?.text || ''}\n${code}`);
  const reference = `\n图片识别内容：\n${code}`;
  const request = appendSelectedInstruction(`根据图片实际识别出的以下结构制作可编辑图表。保持节点与关系，不虚构额外内容。\n用户要求：${prompt}`,
    options.drawingInstruction,60000-reference.length)+reference;
  const response = await modelFetch('/api/excalidraw/stream',{method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({projectId:'image-preparation',runId:crypto.randomUUID(),baseRevision:'',mode:'generate',elements:[],availableLibraryItems:library,
      reasoningEffort:options.reasoningEffort || 'default',
      prompt:request})});
  if (!response.ok || !response.body) throw new Error('图片图表生成失败，附件已保留');
  const design = new NativeDesign([],[],library.map(item=>item.libraryItemId));
  for await (const data of readSse(response.body,signal)) {
    const event = JSON.parse(data) as NativeEvent;
    if (event.type === 'error') throw new Error(event.message);
    if (event.type === 'record') design.accept(recordSchema.parse(event.record));
    if (event.type === 'complete') return {kind:'native_scene',scene:{elements:await new NativeSceneConverter(design).render(true)},summary:'已重建为可编辑图表'};
  }
  throw new Error('图片图表生成提前结束，原画布未更改');
}
