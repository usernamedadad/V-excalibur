"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { updateProject } from "../projectApi";
import { useChatStore } from "../stores/chatStore";
import type { ProjectRecord } from "../shared/types";
import type { AttachmentContext } from "../attachments/context";
import { awaitAttachmentWork } from "../attachments/run";
import { projectDraftSession } from '../projectDrafts';

const writes = new Map<string, Promise<void>>();
let applyingPersisted = false;

export async function awaitProjectContextWrites(projectId: string, signal: AbortSignal) {
  await awaitAttachmentWork(() => writes.get(projectId) || Promise.resolve(), signal);
}

export function applyPersistedProjectContext(projectId: string, context: AttachmentContext) {
  if (useChatStore.getState().contextProjectId !== projectId) throw new Error("Reference project changed");
  applyingPersisted = true;
  try { useChatStore.setState({ contextSources: context.contextSources, uploadedImages: context.referenceImages }); }
  finally { applyingPersisted = false; }
}

/** Scope reference context to the opened project, never the previous global chat session. */
export function useProjectContext(project: ProjectRecord | null) {
  const id = project?.id;
  const draftSession=useRef<string|null>(null);
  draftSession.current=project ? projectDraftSession(project) : null;
  useEffect(() => {
    if (!project) return;
    useChatStore.setState({ contextProjectId: project.id, contextSources: project.contextSources || [], uploadedImages: project.referenceImages || [] });
    let queue = writes.get(project.id) || Promise.resolve();
    const unsubscribe = useChatStore.subscribe((state, previous) => {
      if (state.contextSources === previous.contextSources && state.uploadedImages === previous.uploadedImages) return;
      if (applyingPersisted || state.contextProjectId !== project.id) return;
      const contextSources = state.contextSources;
      // Existing editor uploads may contain ephemeral blob URLs; never persist those as image sources.
      const referenceImages = state.uploadedImages.filter(image => image.url.startsWith("data:image/"));
      const expectedDraftSessionId=draftSession.current;
      queue = queue.then(async () => { await updateProject(project.id, { contextSources, referenceImages,expectedDraftSessionId }); })
        .catch(() => { toast.error("参考资料保存失败 / Could not save references"); });
      writes.set(project.id, queue);
      const write = queue;
      void write.finally(() => { if (writes.get(project.id) === write) writes.delete(project.id); });
    });
    return () => {
      unsubscribe();
      if (useChatStore.getState().contextProjectId === project.id) {
        useChatStore.setState({ contextProjectId: null, contextSources: [], uploadedImages: [] });
      }
    };
    // Restore once per project; subsequent saves must not overwrite an in-progress Composer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}
