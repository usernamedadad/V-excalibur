import type { AssetRecord, FlowDirection, EditorMode, ProjectRecord, ProjectVersionRecord, ProjectVersionSummary } from "@/lib/shared/types";
import { PendingWrites } from "./performance/pendingWrites";
import { workspace } from "./local/database";
import { localId, recordVersion, requireProject, writeProject } from "./local/repository";
import { homeDrafts } from "./homeDraft";

export { listProjectDrafts, readDraftPreview, switchLocalDraft as switchProjectDraft } from "./local/drafts";
export type { AssetRecord, EditorMode, FlowDirection, ProjectRecord, ProjectVersionRecord, ProjectVersionSummary };

const pendingProjectWrites = new PendingWrites<ProjectRecord>();

function validateCanvas({ lastMode, direction }: { lastMode?: EditorMode; direction?: FlowDirection }) {
  if (lastMode && !["mermaid", "excalidraw"].includes(lastMode)) throw new Error("该格式仅支持历史文件导出");
  if (direction && !["TD", "LR", "BT", "RL"].includes(direction)) throw new Error("方向无效");
}

export async function listProjects(): Promise<ProjectRecord[]> {
  return workspace.projects.orderBy("updatedAt").reverse().toArray();
}

export async function createProject(payload: {
  name?: string;
  lastMode?: EditorMode;
  direction?: FlowDirection;
  initialScene?: ProjectRecord["excalidrawData"];
} = {}, { signal }: { signal?: AbortSignal } = {}): Promise<ProjectRecord> {
  signal?.throwIfAborted();
  validateCanvas(payload);
  const now = new Date().toISOString();
  const name = payload.name?.trim();
  const mode = payload.lastMode || "excalidraw";
  if (payload.initialScene && mode !== "excalidraw") throw new Error("原生图稿仅支持 Excalidraw");
  const project: ProjectRecord = {
    id: localId("proj"), name: name || "未命名项目", nameSource: name ? "user" : "initial",
    lastMode: mode, activeProjection: mode, direction: payload.direction || "TD",
    createdAt: now, updatedAt: now, mermaidCode: "", messages: [],
    excalidrawData: payload.initialScene ? structuredClone(payload.initialScene) : { elements: [] },
    ...(payload.initialScene ? { excalidrawSource: "native" } : {}),
  };
  return workspace.transaction("rw", workspace.projects, workspace.versions, async () => {
    signal?.throwIfAborted();
    await workspace.projects.add(project);
    await recordVersion(project, "user", "创建项目");
    signal?.throwIfAborted();
    return project;
  });
}

export async function getProject(id: string, { signal }: { signal?: AbortSignal } = {}): Promise<ProjectRecord> {
  signal?.throwIfAborted();
  return requireProject(id);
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
    sameDraftChatEdit?: boolean;
    toggleChatEdit?: {messageId:string;state:'applied'|'undone'};
    resolveChatProposal?: {messageId:string;decision:'confirm'|'cancel'};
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
  options.signal?.throwIfAborted();
  validateCanvas(payload);
  // Freeze the patch at call time. Undefined optional fields must not clear stored values.
  const body = JSON.stringify(payload);
  const write = () => writeProject(projectId, JSON.parse(body), options.signal);
  if (options.signal) return write();
  return pendingProjectWrites.run(projectId, options.keepalive ? "exit:" + body : body, write);
}

export async function deleteProject(id: string, { signal }: { signal?: AbortSignal } = {}): Promise<{ id: string }> {
  signal?.throwIfAborted();
  await homeDrafts.delete(`image-launch:${id}`);
  return workspace.transaction("rw", workspace.projects, workspace.versions, workspace.images, async () => {
    signal?.throwIfAborted();
    await workspace.projects.delete(id);
    await workspace.versions.where("projectId").equals(id).delete();
    await workspace.images.where("projectId").equals(id).delete();
    return { id };
  });
}

export async function deleteAllProjects(): Promise<{ deleted_count: number }> {
  await homeDrafts.where("id").startsWith("image-launch:").delete();
  return workspace.transaction("rw", workspace.projects, workspace.versions, workspace.images, async () => {
    const deleted_count = await workspace.projects.count();
    await workspace.projects.clear();
    await workspace.versions.clear();
    await workspace.images.clear();
    return { deleted_count };
  });
}

export async function listAssets(): Promise<AssetRecord[]> {
  return workspace.assets.orderBy("updatedAt").reverse().toArray();
}

export async function createAsset(payload: Pick<AssetRecord, "type" | "name" | "content" | "url">): Promise<AssetRecord> {
  const now = new Date().toISOString();
  const asset = { ...payload, id: localId("asset"), createdAt: now, updatedAt: now };
  await workspace.assets.add(asset);
  return asset;
}

export async function deleteAsset(id: string): Promise<{ id: string }> {
  await workspace.assets.delete(id);
  return { id };
}

export async function listHistory(): Promise<ProjectVersionSummary[]> {
  const versions = await workspace.versions.toArray();
  return versions.map(({ snapshot, ...summary }) => ({ ...summary, projectName: snapshot.name }));
}

export async function getProjectHistory(id: string): Promise<ProjectVersionRecord[]> {
  return workspace.versions.where("[projectId+versionNumber]").between([id, 0], [id, Infinity]).reverse().toArray();
}

export async function restoreProjectVersion(id: string, versionId: string): Promise<ProjectRecord> {
  return workspace.transaction("rw", workspace.projects, workspace.versions, async () => {
    const old = await workspace.versions.get(versionId);
    if (!old || old.projectId !== id) throw new Error("版本不存在");
    const restored = { ...old.snapshot, id, draftSessionId: localId("session"), updatedAt: new Date().toISOString() };
    await workspace.projects.put(restored);
    await recordVersion(restored, "restore", "恢复版本");
    return restored;
  });
}
