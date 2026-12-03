import type { AssetRecord, FlowDirection, EditorMode, ProjectRecord, ProjectVersionRecord, ProjectVersionSummary } from "@/lib/shared/types";
import { PendingWrites } from "./performance/pendingWrites";
import { localRequest } from "./local/request";

const pendingProjectWrites = new PendingWrites<ProjectRecord>();

export type { AssetRecord, FlowDirection, EditorMode, ProjectRecord, ProjectVersionRecord, ProjectVersionSummary };

async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  return await localRequest(url, init) as T;
}

/** 兼容旧入口；公开站点不再自动导入匿名浏览器数据。 */
export async function migrateFromJSON(projects: ProjectRecord[]): Promise<void> {
  void projects;
}

export async function listProjects(): Promise<ProjectRecord[]> {
  return apiRequest<ProjectRecord[]>("/api/projects");
}

export async function createProject(payload?: {
  name?: string;
  lastMode?: EditorMode;
  direction?: FlowDirection;
}, options: { signal?: AbortSignal } = {}): Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>("/api/projects", {
    method: "POST",
    signal: options.signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: payload?.name,
      lastMode: payload?.lastMode || "excalidraw",
      direction: payload?.direction || "TD",
    }),
  });
}

export async function getProject(projectId: string, options: { signal?: AbortSignal } = {}): Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>(`/api/projects/${encodeURIComponent(projectId)}`, { signal: options.signal });
}

export async function updateProject(
  projectId: string,
  payload: {
    name?: string;
    generationDetailLevel?: ProjectRecord["generationDetailLevel"];
    documentCanvas?: ProjectRecord['documentCanvas'];
    nativeComposition?:ProjectRecord['nativeComposition'];
    generatedTitle?: string;
    lastMode?: EditorMode;
    direction?: FlowDirection;
    excalidrawData?: ProjectRecord["excalidrawData"];
    excalidrawSource?: ProjectRecord["excalidrawSource"];
    excalidrawStyle?: ProjectRecord['excalidrawStyle'];
    excalidrawCorners?: ProjectRecord['excalidrawCorners'];
    excalidrawOriginalBackground?: string;
    expectedSceneRevision?: string;
    expectedDraftSessionId?: string | null;
    startNewDraft?: boolean;
    mermaidCode?: string;
    mermaidAppearance?: ProjectRecord['mermaidAppearance'];
    skeletonElements?: ProjectRecord["skeletonElements"];
    prompt?: string;
    contextSources?: ProjectRecord["contextSources"];
    referenceImages?: ProjectRecord["referenceImages"];
    messages?: ProjectRecord["messages"];
    diagramDocument?: ProjectRecord["diagramDocument"];
    visualDocument?: ProjectRecord["visualDocument"];
    activeProjection?: ProjectRecord["activeProjection"];
    migration?: ProjectRecord["migration"];
  },
  options: { keepalive?: boolean; signal?: AbortSignal } = {},
): Promise<ProjectRecord> {
  const body = JSON.stringify(payload);
  if (options.signal) {
    options.signal.throwIfAborted();
    return apiRequest<ProjectRecord>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body, signal: options.signal,
    });
  }
  // Keepalive writes are not queued behind ordinary writes during page exit.
  return pendingProjectWrites.run(projectId, JSON.stringify([body, Boolean(options.keepalive)]), () => apiRequest<ProjectRecord>(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: options.keepalive,
  }));
}

export async function deleteProject(projectId: string, options: { signal?: AbortSignal } = {}): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
    signal: options.signal,
  });
}

export async function deleteAllProjects(): Promise<{ deleted_count: number }> {
  const result = await apiRequest<{ deletedCount: number }>("/api/projects", { method: "DELETE" });
  return { deleted_count: result.deletedCount };
}

export async function listAssets(): Promise<AssetRecord[]> {
  return apiRequest<AssetRecord[]>("/api/assets");
}

export async function createAsset(payload: {
  type: AssetRecord["type"];
  name: string;
  content: string;
  url?: string;
}): Promise<AssetRecord> {
  return apiRequest<AssetRecord>("/api/assets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function deleteAsset(assetId: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/assets/${encodeURIComponent(assetId)}`, { method: "DELETE" });
}

export async function listHistory(): Promise<ProjectVersionSummary[]> {
  return apiRequest<ProjectVersionSummary[]>("/api/history");
}

export async function getProjectHistory(projectId: string): Promise<ProjectVersionRecord[]> {
  return apiRequest<ProjectVersionRecord[]>(`/api/projects/${encodeURIComponent(projectId)}/history`);
}

export async function switchProjectDraft(projectId:string,versionId:string,expectedUpdatedAt:string):Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>(`/api/projects/${encodeURIComponent(projectId)}/drafts`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({versionId,expectedUpdatedAt}),
  });
}

export async function restoreProjectVersion(projectId: string, versionId: string): Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>(`/api/projects/${encodeURIComponent(projectId)}/history`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ versionId }),
  });
}
