"use client";

import { useEffect, useRef, useState } from "react";
import { attachmentProjectRevision, type AttachmentTarget } from "@/lib/attachments/destination";
import { getProject } from '@/lib/projectApi';
import { toast } from 'sonner';
import { AttachmentRequestError } from "@/lib/attachments/run";
import { commitPreparedImage } from "@/lib/local/attachmentImage";
import type { ProjectRecord } from "@/lib/shared/types";
import type { ExcalidrawApi } from "../types";

export function useExcalidrawAttachmentTarget(options: {
  projectId: string; project: ProjectRecord | null; api: ExcalidrawApi; ready: boolean;
  lockRef: React.MutableRefObject<boolean>; flush: (signal: AbortSignal) => Promise<ProjectRecord>;
  onCommitted: (project:ProjectRecord) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "snapshot" | "commit" | "uncertain">("idle");
  const phaseRef = useRef(phase);
  const liveRef = useRef(true);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const cancelRef = useRef<(() => void) | undefined>(undefined);
  const fingerprint = () => {
    const api = optionsRef.current.api;
    return JSON.stringify({ elements: api?.getSceneElementsIncludingDeleted?.() || api?.getSceneElements(), files: api?.getFiles() });
  };
  const lock = (value: typeof phase) => {
    phaseRef.current = value;
    optionsRef.current.lockRef.current = value !== "idle";
    if (liveRef.current) setPhase(value);
  };
  const apply = (result:ProjectRecord, captureUpdate:'IMMEDIATELY'|'NEVER'='IMMEDIATELY') => {
    const api = optionsRef.current.api;
    const previousIds = new Set(api.getSceneElements().map((element:{id:string}) => element.id));
    const added = (result.excalidrawData?.elements || []).filter(element => !element.isDeleted && !previousIds.has(element.id));
    api.addFiles(Object.values(result.excalidrawData?.files || {}));
    api.updateScene({elements:result.excalidrawData?.elements || [],captureUpdate});
    optionsRef.current.onCommitted(result);
    if (added.length && captureUpdate === 'IMMEDIATELY') toast.message('图片内容已加入画布',{
      action:{label:'定位',onClick:()=>api.scrollToContent(added,{fitToContent:true,viewportZoomFactor:0.8,animate:false})},
    });
  };
  const reopen = async () => {
    const result = await getProject(optionsRef.current.projectId);
    if (!liveRef.current || result.id !== optionsRef.current.projectId) return;
    apply(result,'NEVER'); lock('idle');
  };
  useEffect(() => {
    liveRef.current = true;
    const stopEditing = (event: Event) => {
      if (!optionsRef.current.lockRef.current || event.target instanceof Element && event.target.closest("[data-attachment-lock]")) return;
      event.preventDefault(); event.stopImmediatePropagation();
    };
    document.addEventListener("keydown", stopEditing, true);
    document.addEventListener("paste", stopEditing, true);
    return () => {
      liveRef.current = false; cancelRef.current?.();
      document.removeEventListener("keydown", stopEditing, true);
      document.removeEventListener("paste", stopEditing, true);
    };
  }, []);

  const target: AttachmentTarget | undefined = options.ready && options.api && options.project?.id === options.projectId ? {
    allowInsert: true,
    canCancel: () => phaseRef.current !== 'commit',
    capture: async (signal, cancel) => {
      const projectId = optionsRef.current.projectId;
      cancelRef.current = cancel;
      const checkScope = () => {
        signal.throwIfAborted();
        if (!liveRef.current || optionsRef.current.projectId !== projectId
          || optionsRef.current.project?.id !== projectId) throw new Error("Project changed before attachment commit");
      };
      checkScope();
      lock("snapshot");
      let revision: string;
      let scene: string;
      let captured = false;
      try {
        const snapshot = await optionsRef.current.flush(signal);
        checkScope();
        revision = await attachmentProjectRevision(snapshot);
        checkScope();
        scene = fingerprint();
        captured = true;
      } finally { lock("idle"); if (!captured) cancelRef.current = undefined; }
      return {
        dispose: () => { cancelRef.current = undefined; },
        commit: async (prepared, file, destination, commitSignal) => {
          checkScope();
          if (fingerprint() !== scene) throw new Error("转换期间画布已被编辑，结果未提交；请重新发送附件。 / Canvas edited; attachment not committed.");
          lock("commit");
          let requested = false;
          try {
            checkScope();
            commitSignal.throwIfAborted();
            requested = true;
            const result = await commitPreparedImage(projectId, revision, prepared, file, destination, commitSignal);
            if (!liveRef.current || optionsRef.current.projectId !== projectId) return;
            if (result.id !== projectId) throw new Error("Unexpected attachment commit project");
            apply(result);
            lock('idle');
          } catch (error) {
            if (requested && !(error instanceof AttachmentRequestError)) lock("uncertain");
            else lock("idle");
            throw error;
          }
        },
      };
    },
  } : undefined;
  return { target, phase, cancel: () => cancelRef.current?.(), reopen };
}
