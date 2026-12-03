import { workspace } from './database';
import { localId, recordVersion, requireProject } from './repository';
import { collectProjectDrafts, projectDraftId } from '../projectDrafts';

/** Switch locally without a model call; retain both drafts and reject stale writes. */
export async function switchLocalDraft(projectId:string, versionId:string, expectedUpdatedAt:string) {
  return workspace.transaction('rw',workspace.projects,workspace.versions,async()=>{
    const current=await requireProject(projectId);
    if(current.updatedAt!==expectedUpdatedAt)throw new Error('项目已改变，请重新打开图稿历史后重试');
    const chosen=await workspace.versions.get(versionId);
    if(!chosen || chosen.projectId!==projectId)throw new Error('图稿不存在或不属于当前项目');
    const versions=await workspace.versions.where('projectId').equals(projectId).toArray();
    const draft=collectProjectDrafts(current,versions).find(value=>value.id===projectDraftId(chosen.snapshot));
    if(!draft)throw new Error('该版本没有可切换的图稿');
    if(draft.current)return current;
    await recordVersion(current,'autosave','切换图稿前');
    const restored={...draft.snapshot,id:current.id,draftSessionId:localId('session'),name:current.name,nameSource:current.nameSource,
      createdAt:current.createdAt,updatedAt:new Date().toISOString()};
    await workspace.projects.put(restored);
    await recordVersion(restored,'restore','切换图稿');
    return restored;
  });
}
