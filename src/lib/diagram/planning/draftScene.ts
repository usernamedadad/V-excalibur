import type { ProjectRecord } from "@/lib/shared/types";

/** Excalidraw increments an element version when its editable content changes. */
export function sceneEditSignature(elements: readonly Record<string, unknown>[]): string {
  return elements.map((element) => [
    element.id, element.version, element.versionNonce, element.isDeleted === true ? 1 : 0,
  ].join(":")).join("|");
}

/** Stored backgrounds can change without incrementing an element version. */
export function storedSceneRevision(project: ProjectRecord): string {
  const scene = project.excalidrawData;
  const background = scene?.appState?.viewBackgroundColor;
  return sceneEditSignature(scene?.elements || []) + (background ? `|paper:${background}` : "");
}

export class SceneConflictError extends Error {
  constructor() {
    super("画布已在其他位置修改，请刷新后重试 / Drawing changed elsewhere. Reload to continue.");
  }
}
