import { workspace } from "./database";
import type { ProjectRecord, ProjectVersionRecord, VersionSource } from "../shared/types";
import { projectGenerationUpdates } from "../server/projectGenerationMetadata";
import { SceneConflictError, storedSceneRevision } from "../diagram/planning/draftScene";
import { hasDraftContent, projectDraftSession } from '../projectDrafts';
export const localId=(prefix:string)=>`${prefix}_${crypto.randomUUID().replaceAll("-","")}`;
export function newDraftFields(title:string): Pick<ProjectRecord,'draftId'|'draftSessionId'|'draftTitle'|'draftCreatedAt'> {
  return {draftId:localId('draft'),draftSessionId:localId('session'),draftTitle:title.trim().slice(0,120) || '未命名图稿',draftCreatedAt:new Date().toISOString()};
}
export async function requireProject(id:string) {
  const project=await workspace.projects.get(id);
  if(!project)throw new Error("本地项目不存在 / Local project not found");
  return project;
}
export async function recordVersion(project:ProjectRecord,source:VersionSource,label?:string) {
  // Read only the last index key, never the full history of scene snapshots.
  const [last] = await workspace.versions.where("[projectId+versionNumber]")
    .between([project.id, 0], [project.id, Infinity]).reverse().limit(1).keys();
  const version:ProjectVersionRecord={id:localId("ver"),projectId:project.id,
    versionNumber:Array.isArray(last) ? Number(last[1]) + 1 : 1,snapshot:structuredClone(project),
    source,label,createdAt:new Date().toISOString()};
  await workspace.versions.add(version);
}
export async function writeProject(id:string,input:Partial<ProjectRecord>&{generatedTitle?:string;expectedSceneRevision?:string;expectedDraftSessionId?:string|null;startNewDraft?:boolean},signal?:AbortSignal) {
  signal?.throwIfAborted();
  return workspace.transaction("rw",workspace.projects,workspace.versions,async()=>{
    const current=await requireProject(id),{expectedSceneRevision,expectedDraftSessionId,startNewDraft,...payload}=input;
    if(expectedDraftSessionId!==undefined && projectDraftSession(current)!==expectedDraftSessionId)throw new Error('图稿已切换，旧图稿的保存未覆盖当前内容');
    if (expectedSceneRevision !== undefined && storedSceneRevision(current) !== expectedSceneRevision) throw new SceneConflictError();
    const changes=projectGenerationUpdates(current,payload);
    if(startNewDraft) Object.assign(changes,newDraftFields(payload.generatedTitle || payload.prompt?.split('\n')[0] || current.name));
    if(Object.entries(changes).every(([k,v])=>JSON.stringify(current[k as keyof ProjectRecord])===JSON.stringify(v)))return current;
    const updated={...current,...changes,id,updatedAt:new Date().toISOString()};
    if(startNewDraft && !hasDraftContent(updated))throw new Error('没有可保存的新图稿，当前图已保留');
    signal?.throwIfAborted();
    if(startNewDraft)await recordVersion(current,'autosave','生成新图稿前');
    await workspace.projects.put(updated);
    const sceneChange="excalidrawData" in changes||"diagramDocument" in changes||"mermaidCode" in changes;
    if(sceneChange||"name" in changes)await recordVersion(updated,sceneChange?"ai":"user");
    signal?.throwIfAborted();return updated;
  });
}
