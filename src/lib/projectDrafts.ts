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

/** Keep the latest complete snapshot per draft; ordinary autosaves are not new drafts. */
export function collectProjectDrafts(project: ProjectRecord, versions: ProjectVersionRecord[]): ProjectDraft[] {
  const drafts = new Map<string, ProjectDraft>();
  const put = (snapshot: ProjectRecord, versionId?: string) => {
    if (snapshot.lastMode === 'drawio') return;
    const id = projectDraftId(snapshot), previous = drafts.get(id);
    drafts.set(id, { id, title: snapshot.draftTitle || snapshot.name || '未命名图稿',
      createdAt: snapshot.draftCreatedAt || previous?.createdAt || snapshot.updatedAt,
      updatedAt: snapshot.updatedAt, versionId: versionId || previous?.versionId, snapshot,
      current: id === projectDraftId(project) });
  };
  [...versions].sort((a, b) => a.versionNumber - b.versionNumber).forEach(version => put(version.snapshot, version.id));
  put(project);
  return [...drafts.values()].filter(value=>hasDraftContent(value.snapshot)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
