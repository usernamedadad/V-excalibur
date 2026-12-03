import type { AttachmentTask } from "./task";
import type { ProjectRecord } from "@/lib/shared/types";
import type { AttachmentContextTarget } from "./context";

export type AttachmentDestination = "new" | "replace" | "insert" | "context";
export type PreparedImage = { kind: "native_scene"; scene: NonNullable<ProjectRecord["excalidrawData"]>; summary?:string };

/** Editors opt in only to combinations their save/reopen pipeline can preserve. */
export interface AttachmentTarget {
  allowInsert: boolean;
  canCancel?: () => boolean;
  capture: (signal: AbortSignal, cancel: () => void) => Promise<{
    commit: (prepared: PreparedImage, file: File, destination: "replace" | "insert", signal: AbortSignal) => Promise<void>;
    dispose?: () => void;
  }>;
}

/** Prefer this project's supported image pipeline. */
export function defaultAttachmentDestination(task: AttachmentTask, target?: AttachmentTarget,
  contextTarget?: AttachmentContextTarget): AttachmentDestination {
  if (task.kind === 'document_layout') return 'new';
  if (task.kind === "diagram") return contextTarget ? "context" : "new";
  if (task.kind === 'auto_image' && task.mode === 'mermaid' && contextTarget) return 'context';
  if (!target) return "new";
  return target.allowInsert ? "insert" : "replace";
}

export function destinationUnavailable(task: AttachmentTask, destination: AttachmentDestination,
  target: AttachmentTarget | undefined, en = false, contextTarget?: AttachmentContextTarget): string | undefined {
  if (destination === "new") return;
  if (task.kind === 'document_layout') return en ? 'Document layout opens a new Excalidraw project.' : '文档排版会打开新的 Excalidraw 项目，保留当前画布。';
  if (destination === "context") return (task.kind === "diagram" || task.kind === 'auto_image' && task.mode === 'mermaid') && contextTarget ? undefined : en
    ? "Current-project context is not ready or is unavailable for this image purpose."
    : "当前项目参考资料尚未就绪，或此图片用途不支持加入对话。";
  if (!target || task.kind === "diagram") return en
    ? "This task currently opens in a new project. Current-canvas composition is not available."
    : "此任务暂只支持新建项目，尚未开放与当前画布的语义合并。";
  if (destination === "insert" && !target.allowInsert) return en
    ? "This canvas does not support inserting image results."
    : "当前画布不支持插入图片重绘结果。";
}

/** Content-based revision: timestamps alone can collide within a millisecond. */
export async function attachmentProjectRevision(project: ProjectRecord): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(project));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}
