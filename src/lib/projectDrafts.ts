import type { ProjectRecord, ProjectVersionRecord } from './shared/types';

export interface ProjectDraft {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  versionId?: string;
  snapshot: ProjectRecord;
  current: boolean;
}
export const projectDraftId = (project: ProjectRecord) => project.draftId || `legacy:${project.lastMode}`;
export const projectDraftSession = (project: Pick<ProjectRecord, 'draftId' | 'draftSessionId'>) => project.draftSessionId || project.draftId || null;
export function hasDraftContent(project: ProjectRecord): boolean {
  if (project.lastMode === 'mermaid') return Boolean(project.mermaidCode?.trim());
  return Boolean(project.excalidrawData?.elements?.some(element => !element.isDeleted)
    || project.visualDocument?.parts.length);
}

/** Only these fields belong in the history list. Never retain a scene, attachment or chat here. */
export function describeDraft(snapshot: ProjectRecord, versionId?: string) {
  return {
    id: projectDraftId(snapshot), versionId, mode: snapshot.lastMode,
    title: snapshot.draftTitle || snapshot.name || '未命名图稿',
    createdAt: snapshot.draftCreatedAt, updatedAt: snapshot.updatedAt,
    // A legitimately empty drawing can still have a recoverable deletion.
    // Do not admit empty generations or unrelated chat inherited from another draft.
    hasContent: hasDraftContent(snapshot) || (snapshot.lastMode==='excalidraw' && snapshot.excalidrawSource==='native'
      && snapshot.messages?.some(m=>m.nativeEdit?.draftId===projectDraftId(snapshot)
        && m.nativeEdit.version===1 && Array.isArray(m.nativeEdit.changes) && (m.nativeEdit.state==='applied'
          ? m.nativeEdit.changes.some(c=>c?.before&&!c.after) : m.nativeEdit.state==='undone' && m.nativeEdit.changes.some(c=>!c?.before&&c?.after)))===true),
  };
}
type DraftInfo = ReturnType<typeof describeDraft>;
export type DraftSummary = Omit<ProjectDraft, 'snapshot'> & { mode: ProjectRecord['lastMode'] };

/** Fold in ascending version order. A later empty draft must hide its older, non-empty versions. */
export function collectDraftSummaries(project: ProjectRecord, ordered: Iterable<DraftInfo>): DraftSummary[] {
  const currentId = projectDraftId(project);
  const drafts = new Map<string, DraftSummary & { hasContent: boolean }>();
  const put = (info: DraftInfo) => {
    if (info.mode === 'drawio') return;
    const previous = drafts.get(info.id);
    drafts.set(info.id, { ...info, current: info.id === currentId,
      createdAt: info.createdAt || previous?.createdAt || info.updatedAt,
      versionId: info.versionId || previous?.versionId });
  };
  for (const info of ordered) put(info);
  put(describeDraft(project));
  return [...drafts.values()].filter(value => value.hasContent).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function collectProjectDrafts(project: ProjectRecord, versions: ProjectVersionRecord[]): ProjectDraft[] {
  const ordered = [...versions].sort((a, b) => a.versionNumber - b.versionNumber);
  const byId = new Map(versions.map(v => [v.id, v.snapshot]));
  return collectDraftSummaries(project, ordered.map(v => describeDraft(v.snapshot, v.id)))
    .map(row => ({ ...row, snapshot: row.current ? project : byId.get(row.versionId!)! }));
}
