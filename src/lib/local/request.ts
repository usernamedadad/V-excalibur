import { workspace } from "./database";
import { localId, recordVersion, requireProject, writeProject } from "./repository";
import type { AssetRecord, ProjectRecord } from "../shared/types";
import { switchLocalDraft } from './drafts';
import { homeDrafts } from '../homeDraft';
export async function localRequest(url:string,init?:RequestInit):Promise<unknown> {
  const [, , resource, encodedId, action]=url.split("/"),id=encodedId?decodeURIComponent(encodedId):"";
  const method=init?.method||"GET",signal=init?.signal||undefined;
  signal?.throwIfAborted();
  const body=typeof init?.body==="string"?JSON.parse(init.body):{};
  if(resource==="history")return (await workspace.versions.toArray()).map(v=>({...v,projectName:v.snapshot.name,snapshot:undefined}));
  if(resource==="assets") {
    if(method==="GET")return workspace.assets.orderBy("updatedAt").reverse().toArray();
    if(method==="DELETE"){await workspace.assets.delete(id);return{id};}
    const now=new Date().toISOString(),asset:AssetRecord={...body,id:localId("asset"),createdAt:now,updatedAt:now};
    await workspace.assets.add(asset);return asset;
  }
  if(resource!=="projects")throw new Error("Unsupported local resource");
  if(action==='drafts' && method==='POST')return switchLocalDraft(id,body.versionId,body.expectedUpdatedAt);
  if(action==="history") {
    if(method==="GET")return (await workspace.versions.where("projectId").equals(id).toArray()).sort((a,b)=>b.versionNumber-a.versionNumber);
    return workspace.transaction("rw",workspace.projects,workspace.versions,async()=>{
      const old=await workspace.versions.get(body.versionId);
      if(!old||old.projectId!==id)throw new Error("版本不存在");
      const restored={...old.snapshot,id,draftSessionId:localId('session'),updatedAt:new Date().toISOString()};
      await workspace.projects.put(restored);await recordVersion(restored,"restore","恢复版本");return restored;
    });
  }
  if(method==="GET")return id?requireProject(id):workspace.projects.orderBy("updatedAt").reverse().toArray();
  if(method==="PATCH") {
    if(body.lastMode && !["mermaid","excalidraw"].includes(body.lastMode))throw new Error("该格式仅支持历史文件导出");
    if(body.direction && !["TD","LR","BT","RL"].includes(body.direction))throw new Error("方向无效");
    return writeProject(id,body,signal);
  }
  if(method==="DELETE") {
    if(id)await homeDrafts.delete(`image-launch:${id}`);
    else await homeDrafts.where('id').startsWith('image-launch:').delete();
    return workspace.transaction("rw",workspace.projects,workspace.versions,workspace.images,async()=>{
    signal?.throwIfAborted();
    if(id){await workspace.projects.delete(id);await workspace.versions.where("projectId").equals(id).delete();await workspace.images.where("projectId").equals(id).delete();return{id};}
    const deletedCount=await workspace.projects.count();await workspace.projects.clear();await workspace.versions.clear();await workspace.images.clear();return{deletedCount};
    });
  }
  const now=new Date().toISOString();
  if(body.lastMode && !["mermaid","excalidraw"].includes(body.lastMode))throw new Error("不再支持创建此格式");
  if(body.direction && !["TD","LR","BT","RL"].includes(body.direction))throw new Error("方向无效");
  const project:ProjectRecord={id:localId("proj"),name:body.name?.trim()||"未命名项目",nameSource:body.name?.trim()?"user":"initial",
    lastMode:body.lastMode||"excalidraw",direction:body.direction||"TD",createdAt:now,updatedAt:now,
    excalidrawData:{elements:[]},mermaidCode:"",messages:[],activeProjection:body.lastMode||"excalidraw"};
  await workspace.transaction("rw",workspace.projects,workspace.versions,async()=>{
    signal?.throwIfAborted();await workspace.projects.add(project);await recordVersion(project,"user","创建项目");signal?.throwIfAborted();
  });return project;
}
