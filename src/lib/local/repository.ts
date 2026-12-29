import { workspace } from "./database";
import type { ChatMessage, ProjectRecord, ProjectVersionRecord, VersionSource } from "../shared/types";
import { projectGenerationUpdates } from "../server/projectGenerationMetadata";
import { SceneConflictError, storedSceneRevision } from "../diagram/planning/draftScene";
import {advanceNativeChatEdit,NativeChatEditError} from '../excalidraw/native/chatEditAction';
import {applyNativeChatProposal,closeNativeChatProposal} from '../excalidraw/native/chatEditProposal';
import type {SceneElement} from '../excalidraw/native/design';
import {currentComposition} from '../excalidraw/composition/document';
import { hasDraftContent, projectDraftId, projectDraftSession } from '../projectDrafts';
export const localId=(prefix:string)=>`${prefix}_${crypto.randomUUID().replaceAll("-","")}`;
export function newDraftFields(title:string): Pick<ProjectRecord,'draftId'|'draftSessionId'|'draftTitle'|'draftCreatedAt'> {
  return {draftId:localId('draft'),draftSessionId:localId('session'),draftTitle:title.trim().slice(0,120) || '未命名图稿',draftCreatedAt:new Date().toISOString()};
}
export async function requireProject(id:string) {
  const project=await workspace.projects.get(id);
  if(!project)throw new Error("本地项目不存在 / Local project not found");
  return project;
}
const MAX_VERSIONS_PER_PROJECT = 40;
const MAX_ARCHIVED_CODE_CHARS = 32_768;

function compactSnapshotForHistory(project: ProjectRecord): ProjectRecord {
  const copy = structuredClone(project);
  if (copy.messages?.length) {
    copy.messages = copy.messages.map(message =>
      message.code && message.codeLanguage !== 'Mermaid' && message.code.length > MAX_ARCHIVED_CODE_CHARS
        ? { ...message, code: undefined }
        : message);
  }
  return copy;
}

export async function recordVersion(project:ProjectRecord,source:VersionSource,label?:string) {
  // Read only the last index key, never the full history of scene snapshots.
  const [last] = await workspace.versions.where("[projectId+versionNumber]")
    .between([project.id, 0], [project.id, Infinity]).reverse().limit(1).keys();
  const version:ProjectVersionRecord={id:localId("ver"),projectId:project.id,
    versionNumber:Array.isArray(last) ? Number(last[1]) + 1 : 1,snapshot:compactSnapshotForHistory(project),
    source,label,createdAt:new Date().toISOString()};
  await workspace.versions.add(version);
  // Keep IndexedDB bounded on heavily edited projects without losing any distinct draft.
  const all = await workspace.versions.where("[projectId+versionNumber]")
    .between([project.id, 0], [project.id, Infinity]).toArray();
  if (all.length > MAX_VERSIONS_PER_PROJECT) {
    const latestPerDraft = new Map<string, string>();
    for (const item of all) latestPerDraft.set(projectDraftId(item.snapshot), item.id);
    const protectedIds = new Set(latestPerDraft.values());
    let excess = all.length - MAX_VERSIONS_PER_PROJECT;
    const removable: string[] = [];
    for (const item of all) {
      if (excess <= 0) break;
      if (protectedIds.has(item.id)) continue;
      removable.push(item.id);
      excess--;
    }
    if (removable.length) await workspace.versions.bulkDelete(removable);
  }
}
/** Native chat is append-only during ordinary saves. Another tab may have
 * appended messages without changing scene geometry, and a late React effect
 * may still contain an obsolete action state. Existing durable records win.
 * Legacy rows without IDs use occurrence counting so identical old messages
 * are not multiplied or collapsed. Attachment status writes have their own
 * transaction; never replay an obsolete attachment status from chat.
 */
function mergeNativeMessages(saved:ChatMessage[],incoming:ChatMessage[]):ChatMessage[]{
  const key=(message:ChatMessage)=>message.id ? 'id:'+message.id :
    message.attachment?.id ? 'attachment:'+message.attachment.id : 'legacy:'+JSON.stringify(message);
  const positions=new Map<string,number[]>();
  saved.forEach((message,i)=>{const k=key(message);positions.set(k,[...(positions.get(k)||[]),i]);});
  const next=[...saved],seen=new Map<string,number>();
  for(const message of incoming){
    const k=key(message),occurrence=seen.get(k)||0; seen.set(k,occurrence+1);
    const matches=positions.get(k)||[];
    // Explicit IDs are stable identities, not repeated legacy occurrences.
    const index=matches[message.id||message.attachment?.id?0:occurrence];
    if(index===undefined){
      positions.set(k,[...matches,next.length]);next.push(message);
    }else if(next[index].pending && !message.pending){
      next[index]={...message,...(next[index].nativeEdit?{nativeEdit:next[index].nativeEdit}:{})};
    }
  }
  return next;
}
export async function writeProject(id:string,input:Partial<ProjectRecord>&{generatedTitle?:string;expectedSceneRevision?:string;expectedDraftSessionId?:string|null;startNewDraft?:boolean;sameDraftChatEdit?:boolean;toggleChatEdit?:{messageId:string;state:'applied'|'undone'};resolveChatProposal?:{messageId:string;decision:'confirm'|'cancel'}},signal?:AbortSignal) {
  signal?.throwIfAborted();
  return workspace.transaction("rw",workspace.projects,workspace.versions,async()=>{
    const current=await requireProject(id),{expectedSceneRevision,expectedDraftSessionId,startNewDraft,sameDraftChatEdit,toggleChatEdit,resolveChatProposal,...payload}=input;
    if(expectedDraftSessionId!==undefined && projectDraftSession(current)!==expectedDraftSessionId)throw new Error('图稿已切换，旧图稿的保存未覆盖当前内容');
    if (expectedSceneRevision !== undefined && storedSceneRevision(current) !== expectedSceneRevision) throw new SceneConflictError();
    if ((toggleChatEdit || resolveChatProposal || sameDraftChatEdit) && startNewDraft) throw new Error('A chat edit cannot create a draft');
    if (resolveChatProposal) {
      const msg=current.messages?.find(m=>m.id===resolveChatProposal.messageId);
      const proposal=msg?.nativeEditProposal;
      if(!msg||proposal?.state!=='pending'||proposal.projectId!==current.id||proposal.draftId!==projectDraftId(current))
        throw new NativeChatEditError('draft','No pending proposal belongs to this drawing.');
      const live=payload.excalidrawData;
      // Never write a supplied scene when cancelling or expiring an old action.
      delete payload.excalidrawData;
      let nextMessage:ChatMessage;
      if(resolveChatProposal.decision==='cancel'){
        nextMessage={...msg,nativeEditProposal:closeNativeChatProposal(proposal,'cancelled')};
      }else{
        let next:ReturnType<typeof applyNativeChatProposal>|undefined;
        try{
          if(!live?.elements)throw new NativeChatEditError('conflict','Missing current drawing.');
          next=applyNativeChatProposal(current,live,proposal);
        }catch(error){
          if(!(error instanceof NativeChatEditError))throw error;
        }
        if(next){
          nextMessage={...msg,nativeEdit:next.action};
          delete nextMessage.nativeEditProposal;
          payload.excalidrawData={...live,elements:next.elements};
          payload.excalidrawSource='native';
          payload.nativeComposition=currentComposition(next.elements,null)
            ?? currentComposition(next.elements,current.nativeComposition);
        }else nextMessage={...msg,nativeEditProposal:closeNativeChatProposal(proposal,'expired')};
      }
      payload.messages=current.messages!.map(m=>m.id===msg.id?nextMessage:m);
    } else if (toggleChatEdit) {
      const msg=current.messages?.find(m=>m.id===toggleChatEdit.messageId);
      if (!msg?.nativeEdit || msg.nativeEdit.state!==toggleChatEdit.state) throw new NativeChatEditError('conflict','The action changed in another view.');
      const scene=payload.excalidrawData;
      if (!scene?.elements || current.excalidrawSource!=='native') throw new NativeChatEditError('draft','This action belongs to a different draft.');
      const next=advanceNativeChatEdit(scene.elements as SceneElement[],msg.nativeEdit,projectDraftId(current));
      payload.excalidrawData={...scene,elements:next.elements};
      payload.messages=current.messages!.map(m=>m.id===msg.id?{...m,nativeEdit:next.action}:m);
      // The original embedded plan retains the identity of removed subjects.
      // Reproject from the live result, so restored subjects return to the
      // sidecar and newer unrelated geometry/names remain authoritative.
      payload.nativeComposition=currentComposition(next.elements,null)
        ?? currentComposition(next.elements,current.nativeComposition);
    } else if (!startNewDraft && current.lastMode==='excalidraw' && current.excalidrawSource==='native'
      && (!payload.lastMode||payload.lastMode==='excalidraw') && payload.messages
      && (payload.messages.length || ('excalidrawData' in payload && expectedDraftSessionId!==undefined))) {
      payload.messages=mergeNativeMessages(current.messages||[],payload.messages);
    }
    const changes=projectGenerationUpdates(current,payload);
    if(startNewDraft) Object.assign(changes,newDraftFields(payload.generatedTitle || payload.prompt?.split('\n')[0] || current.name));
    if(Object.entries(changes).every(([k,v])=>JSON.stringify(current[k as keyof ProjectRecord])===JSON.stringify(v)))return current;
    const updated={...current,...changes,id,updatedAt:new Date().toISOString()};
    if(startNewDraft && !hasDraftContent(updated))throw new Error('没有可保存的新图稿，当前图已保留');
    signal?.throwIfAborted();
    if(startNewDraft)await recordVersion(current,'autosave','生成新图稿前');
    await workspace.projects.put(updated);
    const sceneChange=(['excalidrawData','diagramDocument','mermaidCode'] as const).some(
      key=>key in changes && JSON.stringify(current[key])!==JSON.stringify(changes[key]));
    if(!sameDraftChatEdit && !toggleChatEdit && !resolveChatProposal && (startNewDraft || sceneChange || "name" in changes))await recordVersion(updated,sceneChange?"ai":"user");
    signal?.throwIfAborted();return updated;
  });
}
