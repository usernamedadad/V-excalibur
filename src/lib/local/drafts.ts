import { workspace } from './database';
import { localId, recordVersion, requireProject } from './repository';
import { collectDraftSummaries, describeDraft, projectDraftId, type DraftSummary } from '../projectDrafts';
import type { ProjectRecord } from '../shared/types';

// Version IDs are immutable and imports generate fresh ones. Re-read the ordered keys
// every time (including other tabs' writes), keeping only summaries for the last project.
type DraftIndex = Map<string, ReturnType<typeof describeDraft>>;
let lastIndex: { projectId: string; rows: DraftIndex } | undefined;
const batchSize = 8;

export async function listProjectDrafts(current: ProjectRecord, signal?: AbortSignal) {
  return workspace.transaction('r', workspace.versions, () => readDraftSummaries(current, signal));
}

async function readDraftSummaries(current: ProjectRecord, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const ids = await workspace.versions.where('[projectId+versionNumber]')
    .between([current.id, 0], [current.id, Infinity]).primaryKeys();
  const index: DraftIndex = new Map();
  const cached = lastIndex?.projectId === current.id ? lastIndex.rows : undefined;
  const missing: string[] = [];
  for (const id of ids) {
    const known = cached?.get(id);
    if (known) index.set(id, known);
    else missing.push(id);
  }
  // Bound deserialization/GC for old histories without migrating or rewriting any version.
  lastIndex = { projectId: current.id, rows: index };
  for (let i = 0; i < missing.length; i += batchSize) {
    signal?.throwIfAborted();
    const batch = await workspace.versions.bulkGet(missing.slice(i, i + batchSize));
    signal?.throwIfAborted();
    for (const version of batch) {
      if (!version || version.projectId !== current.id) throw new Error('图稿不存在或不属于当前项目');
      index.set(version.id, describeDraft(version.snapshot, version.id));
    }
  }
  signal?.throwIfAborted();
  return collectDraftSummaries(current, ids.map(id => index.get(id)!));
}

export async function readDraftPreview(projectId: string, draft: Pick<DraftSummary, 'id' | 'current' | 'updatedAt' | 'versionId'>) {
  if (draft.current) {
    const current = await requireProject(projectId);
    if (projectDraftId(current) === draft.id && current.updatedAt === draft.updatedAt) return current;
  } else if (draft.versionId) {
    const version = await workspace.versions.get(draft.versionId);
    if (version?.projectId === projectId && projectDraftId(version.snapshot) === draft.id) return version.snapshot;
  }
  throw new Error('图稿已改变，请重新打开图稿历史');
}

/** Switch locally without a model call; retain both drafts and reject stale writes. */
export async function switchLocalDraft(projectId:string, versionId:string, expectedUpdatedAt:string) {
  return workspace.transaction('rw',workspace.projects,workspace.versions,async()=>{
    const current=await requireProject(projectId);
    if(current.updatedAt!==expectedUpdatedAt)throw new Error('项目已改变，请重新打开图稿历史后重试');
    const chosen=await workspace.versions.get(versionId);
    if(!chosen || chosen.projectId!==projectId)throw new Error('图稿不存在或不属于当前项目');
    const draft=(await readDraftSummaries(current)).find(value=>value.id===projectDraftId(chosen.snapshot));
    if(!draft)throw new Error('该版本没有可切换的图稿');
    if(draft.current)return current;
    const snapshot=draft.versionId===versionId ? chosen.snapshot : await readDraftPreview(projectId,draft);
    await recordVersion(current,'autosave','切换图稿前');
    const restored={...snapshot,id:current.id,draftSessionId:localId('session'),name:current.name,nameSource:current.nameSource,
      createdAt:current.createdAt,updatedAt:new Date().toISOString()};
    await workspace.projects.put(restored);
    await recordVersion(restored,'restore','切换图稿');
    return restored;
  });
}
