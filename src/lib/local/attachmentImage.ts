import { workspace } from "./database";
import { recordVersion, requireProject, newDraftFields } from "./repository";
import { attachmentProjectRevision, type PreparedImage } from "../attachments/destination";

import type { ProjectRecord } from "../shared/types";
import { mergeAttachmentScene } from './mergeAttachmentScene';

export async function commitPreparedImage(id:string,expected:string,prepared:PreparedImage,file:File,
  destination:"replace"|"insert",signal:AbortSignal) {
  signal.throwIfAborted();const original=await requireProject(id);
  if(await attachmentProjectRevision(original)!==expected)throw new Error("项目已改变，附件未提交");
  if(original.lastMode!=="excalidraw")throw new Error("图片需要 Excalidraw 画布");
  return workspace.transaction("rw",workspace.projects,workspace.versions,workspace.images,async()=>{
    signal.throwIfAborted();const current=await requireProject(id);
    if(JSON.stringify(current)!==JSON.stringify(original))throw new Error("项目已改变，附件未提交");
    const scene = destination === 'insert' ? mergeAttachmentScene(current.excalidrawData || {},prepared.scene) : prepared.scene;
    const changes:Partial<ProjectRecord> = {excalidrawData:scene,excalidrawSource:'native',diagramDocument:undefined,visualDocument:undefined,activeProjection:'excalidraw',
      ...(destination === 'replace' ? {messages:[],prompt:'',contextSources:[],referenceImages:[]} : {})};
    const summary = prepared.summary || '已加入可编辑图形';
    const uploaded = [...(current.messages || [])].reverse().find(message => message.role === 'user'
      && message.attachment?.name === file.name && message.attachment.status === 'processing');
    const inputMessages = uploaded ? (current.messages || []).filter(message => message.attachment?.batchId === uploaded.attachment!.batchId) : [];
    changes.messages = [...(destination === 'insert' ? current.messages || [] : inputMessages),{role:'assistant',content:summary}];
    const updated={...current,...changes,...(destination==='replace' ? newDraftFields(file.name.replace(/\.[^.]+$/,'')) : {}),updatedAt:new Date().toISOString()};
    await recordVersion(current,"user","附件修改前");
    await workspace.projects.put(updated);await recordVersion(updated,"user","附件修改");signal.throwIfAborted();return updated;
  });
}
