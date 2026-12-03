"use client";

import { useEffect, useRef } from "react";
import { useChatStore } from "@/lib/stores/chatStore";
import { getProject } from "@/lib/projectApi";
import { AttachmentRequestError, awaitAttachmentWork } from "@/lib/attachments/run";
import { commitLocalContext } from "../local/attachmentContext";
import { attachmentContextRevision, serializeAttachmentContext, type AttachmentContext, type AttachmentContextTarget } from "@/lib/attachments/context";
import { applyPersistedProjectContext, awaitProjectContextWrites } from "./useProjectContext";

export function useAttachmentContextTarget(projectId: string): AttachmentContextTarget | undefined {
  const owner = useChatStore(state => state.contextProjectId);
  const live = useRef(false);
  const scope = useRef(projectId);
  scope.current = projectId;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, [projectId]);
  if (!projectId || owner !== projectId) return;
  return { capture: async signal => {
    const check = () => {
      signal.throwIfAborted();
      if (!live.current || scope.current !== projectId || useChatStore.getState().contextProjectId !== projectId) {
        throw new Error("Project changed; references were not applied");
      }
    };
    const localContext = () => {
      const state = useChatStore.getState();
      return { contextSources: state.contextSources, referenceImages: state.uploadedImages.filter(image => image.url.startsWith("data:image/")) };
    };
    check();
    const local = serializeAttachmentContext(localContext());
    await awaitProjectContextWrites(projectId, signal);
    check();
    const project = await awaitAttachmentWork(() => getProject(projectId, { signal }), signal);
    check();
    if (project.id !== projectId || project.visualDocument) throw new Error("This project does not support diagram context");
    if (local !== serializeAttachmentContext(localContext()) || local !== serializeAttachmentContext(project)) {
      throw new Error("参考资料尚未保存或已改变，请重新打开项目核对后重试。 / Reopen the project to check references.");
    }
    const expectedRevision = await attachmentContextRevision(project);
    check();
    return { commit: async (context, commitSignal) => {
      check(); commitSignal.throwIfAborted();
      await awaitProjectContextWrites(projectId, commitSignal);
      check();
      if (local !== serializeAttachmentContext(localContext())) throw new Error("读取期间参考资料已改变，请重新发送。 / References changed during ingestion.");
      let result: AttachmentContext;
      try {
        result = await commitLocalContext(projectId, expectedRevision, context, commitSignal);
      } catch (error) {
        if (error instanceof AttachmentRequestError || commitSignal.aborted) throw error;
        throw new Error("资料提交状态无法确认，请重新打开项目核对；不会自动生成或覆盖画布。 / Reopen to check reference submission.");
      }
      check(); commitSignal.throwIfAborted();
      if (local !== serializeAttachmentContext(localContext())) {
        throw new Error("提交期间参考资料已改变，请重新打开项目核对保存结果；未覆盖当前操作。 / Reopen to reconcile changed references.");
      }
      applyPersistedProjectContext(projectId, result);
    } };
  } };
}
