"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { isReferenceImage, validateReferenceFiles } from "@/lib/excalidraw/referenceLayer";
import { syncVisualExcalidrawScene } from "@/lib/visual/syncExcalidraw";
import { stampVisualSceneRevision } from "@/lib/visual/projectScene";
import type { VisualDocument } from "@/lib/visual/types";
import type { ExcalidrawApi } from "../types";

export function useVisualNativeImport(options: {
  api: ExcalidrawApi; documentRef: React.MutableRefObject<VisualDocument | undefined>;
  lockRef: React.MutableRefObject<boolean>; cancelSave: (elements: any[]) => void;
  resumeSave: () => void;
  persist: (updates: Record<string, any>, strict?: boolean, signal?: AbortSignal) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; active.current?.abort(); }; }, []);
  const importFile = async (file: File) => {
    const { api, documentRef, lockRef } = options;
    const current = documentRef.current;
    if (!current || !api || lockRef.current || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const signature = () => JSON.stringify({ elements: api.getSceneElements(), files: api.getFiles() });
    const before = signature();
    let canceledSave = false;
    let imported = false;
    setBusy(true);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("文件不能超过 5MB");
      const scene = JSON.parse(await file.text());
      controller.signal.throwIfAborted();
      if (scene?.type !== "excalidraw" || !Array.isArray(scene.elements) || scene.elements.length > 10_000) {
        throw new Error("文件不是有效的 Excalidraw 画布，或图元过多");
      }
      if (scene.elements.some((element: Record<string, any>) => !isReferenceImage(element, current.id)
        && element.customData?.visual?.documentId !== current.id)) {
        throw new Error("请导入从当前视觉项目导出的原生文件");
      }
      const sourceFiles = scene.files || {};
      validateReferenceFiles(scene.elements, sourceFiles, current.id);
      const imageIds = new Set(scene.elements.filter((element: Record<string, unknown>) => element.type === "image")
        .map((element: Record<string, unknown>) => element.fileId));
      // Do not feed arbitrary unused JSON records into native addFiles after persistence.
      const files = Object.fromEntries(Object.entries(sourceFiles).filter(([id, value]) => imageIds.has(id)
        && value && typeof value === "object" && (value as Record<string, unknown>).id === id));
      const updated = syncVisualExcalidrawScene(current, scene.elements);
      const elements = stampVisualSceneRevision(scene.elements, updated);
      if (!live.current || documentRef.current !== current || signature() !== before) {
        throw new Error("读取文件期间画布已改变，未导入；请重新操作");
      }
      // Persist first: failed imports must not mutate native files or the live scene.
      lockRef.current = true;
      options.cancelSave(api.getSceneElements());
      canceledSave = true;
      const state = api.getAppState();
      const appState = { viewBackgroundColor: state.viewBackgroundColor, gridSize: state.gridSize, theme: state.theme };
      await options.persist({ visualDocument: updated, excalidrawData: { elements, files, appState } }, true, controller.signal);
      controller.signal.throwIfAborted();
      if (!live.current) return;
      documentRef.current = updated;
      api.addFiles(Object.values(files));
      options.cancelSave(elements);
      api.updateScene({ elements, captureUpdate: "NEVER" });
      imported = true;
      toast.success("可编辑文件已导入");
    } catch (error) {
      if (live.current) toast.error(error instanceof Error ? error.message : "导入失败");
    } finally {
      lockRef.current = false; active.current = null;
      if (live.current && canceledSave && !imported) options.resumeSave();
      if (live.current) setBusy(false);
    }
  };
  return { importFile, busy };
}
