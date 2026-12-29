"use client";
import type {SceneElement} from '@/lib/excalidraw/native/design';
import {NativeChatEditError,equalNativeSceneContent} from '@/lib/excalidraw/native/chatEditAction';
import { SceneConflictError } from '@/lib/diagram/planning/draftScene';
import { documentViewport } from '@/lib/documentCanvas/viewport';
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { syncExcalidrawScene } from "@/lib/diagram/renderers/excalidraw/sync";
import { NativeEdgeHistory } from "@/lib/diagram/renderers/excalidraw/nativeEdgeHistory";
import { repairNativeEdgeLabels } from "@/lib/diagram/renderers/excalidraw/labelEditing";
import { compileEditableExcalidraw } from "@/lib/diagram/renderers/excalidraw/compileClient";
import { projectionNeedsRefresh } from "@/lib/diagram/renderers/projectionLayout";
import { stabilizeOrthogonalArrows } from "@/lib/diagram/renderers/excalidraw/stabilizeOrthogonalArrows";
import { prepareSequenceElements } from "@/lib/diagram/renderers/excalidraw/sequenceEditing";
import { compileEditableVisual } from "@/lib/visual/compileClient";
import { visualSceneMatchesDocument, stampVisualSceneRevision } from "@/lib/visual/projectScene";
import { syncVisualExcalidrawScene } from "@/lib/visual/syncExcalidraw";
import type { DiagramDocument } from "@/lib/diagram/ir/types";
import type { VisualDocument, VisualPart } from "@/lib/visual/types";
import { toast } from "sonner";
import {
  createProject,
  deleteProject,
  getProject,
  updateProject,
  type ProjectRecord,
} from "@/lib/projectApi";
import type { ExcalidrawApi, Message } from "../types";
import { awaitAttachmentWork } from "@/lib/attachments/run";
import type { SceneStyle } from '@/lib/excalidraw/style/profiles';
import type { RectCorners } from '@/lib/excalidraw/style/corners';
import { useProjectPersistence } from '@/lib/hooks/useProjectPersistence';
import { projectDraftSession } from '@/lib/projectDrafts';
import { cancelSceneSave, scheduleSceneSave } from "./sceneSaveTimer";

export const IGNORE_SAVE_DELAY = 300;

function reportSaveFailure(error: unknown) {
  if (error instanceof NativeChatEditError) return;
  if (error instanceof SceneConflictError) {
    toast.error(error.message, { id: 'scene-conflict' });
    return;
  }
  toast.error('本地保存失败，请导出当前画布备份后重试');
}

interface Options {
  projectId: string;
  excalidrawAPI: ExcalidrawApi;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  interactionLockRef?: React.MutableRefObject<boolean>;
}

export function useExcalidrawProject(options: Options) {
  const router = useRouter();
  const { project, acceptProject, direction, setDirection, projectSaving, projectSaveError, saveProject } = useProjectPersistence(reportSaveFailure);
  const [projectLoaded, setProjectLoaded] = useState(!options.projectId);
  const [sceneReady, setSceneReady] = useState(false);
  const [mermaidCode, setMermaidCode] = useState("");
  const [pendingElementsVersion, setPendingElementsVersion] = useState(0);

  const pendingElementsRef = useRef<any[] | null>(null);
  const diagramDocumentRef = useRef<DiagramDocument | undefined>(undefined);
  const sourceRef = useRef<ProjectRecord["excalidrawSource"]>(undefined);
  const nativeEdgeHistoryRef = useRef(new NativeEdgeHistory());
  const visualDocumentRef = useRef<VisualDocument | undefined>(undefined);
  const visualPartHistoryRef = useRef(new Map<string, VisualPart>());
  const ignoreSceneSaveRef = useRef(false);
  const initialSceneReadyRef = useRef(false);
  const expectedInitialIdsRef = useRef<Set<string> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  // Separate the authored canvas from generic project saving/selection/scroll.
  // A normal idle refresh must never prompt just because metadata was saving.
  const manualObservedRef = useRef<string | null>(null);
  const manualDurableRef = useRef<string | null>(null);
  const observeManualScene = useCallback((elements: any[], state?: Record<string, unknown>, baseline = false) => {
    const key = manualSceneKey(elements,state);
    if (baseline || manualDurableRef.current === null) manualDurableRef.current = key;
    manualObservedRef.current = key;
  }, []);
  const lastSceneRevisionRef = useRef("");
  const projectLoadedOnceRef = useRef(false);
  const projectIdRef = useRef(options.projectId);
  projectIdRef.current = options.projectId || projectIdRef.current;

  const setPendingElements = useCallback((elements: any[] | null) => {
    pendingElementsRef.current = elements;
    setPendingElementsVersion((version) => version + 1);
  }, []);

  const applyElements = useCallback((api: ExcalidrawApi, elements: any[]) => {
    ignoreSceneSaveRef.current = true;
    cancelSceneSave(saveTimerRef);
    const pendingFiles = (window as any).__autoflow_pending_files;
    if (pendingFiles && typeof pendingFiles === "object") {
      try {
        api.addFiles(Array.isArray(pendingFiles) ? pendingFiles : Object.values(pendingFiles));
      } catch (error) {
        console.warn("[AutoFlow] Failed to restore files:", error);
      }
      delete (window as any).__autoflow_pending_files;
    }
    api.updateScene({
      elements: structuredClone(elements),
      appState: { viewBackgroundColor: project?.excalidrawData?.appState?.viewBackgroundColor || "#ffffff", currentItemFontFamily: 5, currentItemRoughness: 1 },
      captureUpdate: "NEVER",
    });
    observeManualScene(elements,api.getAppState(),true);
    initialSceneReadyRef.current = true;
    setSceneReady(true);
    window.setTimeout(() => api.scrollToContent(documentViewport(elements), { fitToContent: true, viewportZoomFactor: 0.85, animate: true }), 50);
    window.setTimeout(() => { ignoreSceneSaveRef.current = false; }, IGNORE_SAVE_DELAY);
  }, [project?.excalidrawData?.appState?.viewBackgroundColor,observeManualScene]);

  useEffect(() => {
    if (projectLoadedOnceRef.current) return;
    let isCancelled = false;

    const ensureProject = async () => {
      try {
        if (options.projectId) {
          let data = await getProject(options.projectId);
          if (isCancelled) return;
          if (
            data.excalidrawSource !== "native" && !data.visualDocument && data.diagramDocument?.semantic.nodes.length &&
            projectionNeedsRefresh(data.diagramDocument, "excalidraw")
          ) {
            const compiled = await compileEditableExcalidraw(data.diagramDocument);
            if (isCancelled) return;
            data = await updateProject(data.id, {
              expectedDraftSessionId: projectDraftSession(data),
              lastMode: "excalidraw",
              activeProjection: "excalidraw",
              excalidrawData: { ...data.excalidrawData, elements: compiled.elements, files: compiled.document.projections.excalidraw?.files ?? data.excalidrawData?.files },
              diagramDocument: compiled.document,
            });
          }
          if (data.excalidrawSource !== "native" && data.visualDocument
            && !visualSceneMatchesDocument(data.visualDocument, data.excalidrawData?.elements || [])) {
            const converted = await compileEditableVisual(data.visualDocument, data.excalidrawData?.elements);
            data = { ...data, excalidrawData: { ...data.excalidrawData, elements: converted } };
          }
          if (isCancelled) return;
          if (data.mermaidCode) setMermaidCode(data.mermaidCode);
          if (data.messages?.length) options.setMessages(data.messages as Message[]);
          const projection = data.diagramDocument?.projections.excalidraw;
          const storedElements = data.excalidrawSource !== "native" && !data.visualDocument && projection?.elements?.length
            ? projection.elements
            : data.excalidrawData?.elements;
          if (storedElements?.length) {
            const stableElements = data.excalidrawSource === "native" || data.visualDocument
              ? storedElements : data.diagramDocument
              ? prepareSequenceElements(data.diagramDocument, stabilizeOrthogonalArrows(storedElements))
              : stabilizeOrthogonalArrows(storedElements);
            if (stableElements !== storedElements) {
              data = {
                ...data,
                excalidrawData: { ...data.excalidrawData, elements: stableElements },
                diagramDocument: data.diagramDocument && projection ? {
                  ...data.diagramDocument,
                  projections: { ...data.diagramDocument.projections,
                    excalidraw: { ...projection, elements: stableElements } },
                } : data.diagramDocument,
              };
            }
            lastSceneRevisionRef.current = sceneRevisionKey(stableElements);
            expectedInitialIdsRef.current = new Set(stableElements
              .filter((element) => !element.isDeleted)
              .map((element) => element.id)
              .filter((id): id is string => typeof id === "string"));
            // SDK hydration exposes no visible IDs when this saved draft
            // contains only tombstones. There is nothing to wait for.
            if (!expectedInitialIdsRef.current.size) {
              expectedInitialIdsRef.current=null;
              observeManualScene([],data.excalidrawData?.appState,true);
              initialSceneReadyRef.current=true;
              setSceneReady(true);
            }
          } else if (data.excalidrawSource === "native" || data.visualDocument || !data.diagramDocument?.semantic.nodes.length
            && !data.diagramDocument?.semantic.containers.length
            && !data.diagramDocument?.semantic.edges.length) {
            observeManualScene([],data.excalidrawData?.appState,true);
            initialSceneReadyRef.current = true;
            setSceneReady(true);
          }
          acceptProject(data);
          sourceRef.current = data.excalidrawSource || (data.visualDocument ? "visual" : data.diagramDocument ? "diagram" : "native");
          diagramDocumentRef.current = sourceRef.current === "diagram" ? data.diagramDocument : undefined;
          visualDocumentRef.current = sourceRef.current === "visual" ? data.visualDocument : undefined;
        } else {
          const created = await createProject({ lastMode: "excalidraw", direction: "TD" });
          if (isCancelled) { await deleteProject(created.id); return; }
          acceptProject(created);
          projectIdRef.current = created.id;
          observeManualScene([],undefined,true);
          initialSceneReadyRef.current = true;
          setSceneReady(true);
          const query = new URLSearchParams({ project: created.id });
          router.replace(`/canvas/excalidraw?${query}`);
        }
      } catch (error) {
        console.error("Failed to load/create project", error);
      } finally {
        if (!isCancelled) {
          setProjectLoaded(true);
          projectLoadedOnceRef.current = true;
        }
      }
    };

    void ensureProject();
    return () => { isCancelled = true; };
    // The pending-elements effect handles an API that becomes available after loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.projectId, acceptProject,observeManualScene]);

  useEffect(() => {
    if (!options.excalidrawAPI || !pendingElementsRef.current?.length) return;
    applyElements(options.excalidrawAPI, [...pendingElementsRef.current]);
    setPendingElements(null);
  }, [applyElements, options.excalidrawAPI, pendingElementsVersion, setPendingElements]);

  useEffect(() => {
    const api = options.excalidrawAPI;
    if (!projectLoaded || !api || !expectedInitialIdsRef.current?.size) return;
    let timer: number;
    let attempts = 0;
    const finishHydration = () => {
      const expected = expectedInitialIdsRef.current;
      if (!expected?.size) return;
      const elements = api.getSceneElements();
      if ([...expected].every((id) => elements.some((element: { id?: string }) => element.id === id))) {
        observeManualScene(elements,api.getAppState(),true);
        initialSceneReadyRef.current = true;
        setSceneReady(true);
        expectedInitialIdsRef.current = null;
        api.scrollToContent(documentViewport(elements), project?.visualDocument
          ? { fitToViewport: true, viewportZoomFactor: 0.68, animate: false }
          : { fitToContent: true, viewportZoomFactor: 0.85, animate: false });
      } else if (attempts++ < 80) {
        timer = window.setTimeout(finishHydration, 50);
      } else {
        const fallbackElements = project?.excalidrawData?.elements;
        if (fallbackElements?.length) {
          expectedInitialIdsRef.current = null;
          applyElements(api, fallbackElements);
        } else {
          console.error("[AutoFlow] Saved scene did not hydrate; unlocking editor with warning.");
          expectedInitialIdsRef.current = null;
          initialSceneReadyRef.current = true;
          setSceneReady(true);
          toast.error("画布初始化较慢，如内容显示不完整请刷新页面。");
        }
      }
    };
    timer = window.setTimeout(finishHydration, 100);
    return () => window.clearTimeout(timer);
  }, [options.excalidrawAPI, projectLoaded, project?.visualDocument, project?.excalidrawData?.elements, applyElements, observeManualScene]);

  useEffect(() => () => cancelSceneSave(saveTimerRef), []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (manualObservedRef.current === manualDurableRef.current) return;
      // IndexedDB is asynchronous: do not claim a write on browser unload.
      // Staying in the editor gives the real autosave time to finish.
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload',warn);
    return () => window.removeEventListener('beforeunload',warn);
  }, []);

  const persistProject = useCallback(async (updates: Record<string, any>, strict = false, signal?: AbortSignal) => {
    const updated = await saveProject(updates, { strict, signal });
    if (updated?.excalidrawSource) sourceRef.current = updated.excalidrawSource;
    if (updated && updates.excalidrawData?.elements && manualObservedRef.current !== manualDurableRef.current)
      manualDurableRef.current = manualSceneKey(updated.excalidrawData?.elements || [],updated.excalidrawData?.appState);
  }, [saveProject]);

  const cancelPendingSceneSave = useCallback((elements: any[]) => {
    cancelSceneSave(saveTimerRef);
    lastSceneRevisionRef.current = sceneRevisionKey(elements);
    // A generation/import may replace the canvas programmatically after its
    // atomic save. This is not a new manual gesture. If a real manual change
    // was still dirty before this cancellation, its write must finish first.
    observeManualScene(elements,options.excalidrawAPI?.getAppState(),manualObservedRef.current===manualDurableRef.current);
  }, [observeManualScene,options.excalidrawAPI]);

  useEffect(() => {
    if (!options.projectId || options.messages.length === 0 || options.messages.some(message => message.pending)) return;
    const timer = window.setTimeout(() => {
      if (!options.interactionLockRef?.current) void persistProject({ messages: options.messages });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [options.messages, options.projectId, options.interactionLockRef, persistProject]);

  const scheduleProjectSceneSave = useCallback((
    elements: any[],
    appState?: Record<string, unknown>,
    files?: Record<string, unknown>,
    style?: SceneStyle,
    corners?: RectCorners,
  ) => {
    if (!projectIdRef.current || ignoreSceneSaveRef.current || options.interactionLockRef?.current) return;
    if (!initialSceneReadyRef.current) {
      const expected = expectedInitialIdsRef.current;
      if (!expected || !expected.size || ![...expected].every((id) => elements.some((element) => element.id === id))) return;
      observeManualScene(elements,appState,true);
      initialSceneReadyRef.current = true;
      setSceneReady(true);
    }
    observeManualScene(elements,appState);
    const revisionKey = sceneRevisionKey(elements, appState, style, corners);
    scheduleSceneSave(saveTimerRef, revisionKey, lastSceneRevisionRef.current, () => {
      if (ignoreSceneSaveRef.current || options.interactionLockRef?.current) return;
      let diagramDocument = diagramDocumentRef.current;
      let visualDocument = visualDocumentRef.current;
      let savedElements = elements;
      if (visualDocument && !diagramDocument) {
        try {
          // Native undo may restore source IDs removed from the current semantic revision.
          // Accept only parts seen in this project session, never arbitrary foreign metadata.
          visualDocument.parts.forEach((part) => visualPartHistoryRef.current.set(part.id, part));
          visualDocument = syncVisualExcalidrawScene(visualDocument, elements, visualPartHistoryRef.current);
          savedElements = stampVisualSceneRevision(elements, visualDocument);
          visualDocumentRef.current = visualDocument;
        } catch (error) {
          console.error("Failed to sync visual canvas", error);
          toast.error("当前视觉编辑包含尚不支持的元素或移除了必需特征，未保存；请撤销后重试");
          return;
        }
      }
      if (diagramDocument) {
        const api = options.excalidrawAPI;
        const state = api?.getAppState();
        const repaired = state?.draggingElement || state?.editingTextElement || state?.resizingElement
          ? elements : repairNativeEdgeLabels(diagramDocument, elements);
        savedElements = repaired;
        lastSceneRevisionRef.current = sceneRevisionKey(repaired, appState, style, corners);
        if (repaired !== elements) api?.updateScene({ elements: repaired, captureUpdate: "NEVER" });
        diagramDocument = syncExcalidrawScene(diagramDocument, repaired, undefined, nativeEdgeHistoryRef.current);
        if (diagramDocument.projections.excalidraw) {
          diagramDocument.projections.excalidraw.appState = persistedAppState(appState);
          diagramDocument.projections.excalidraw.files = files;
        }
        diagramDocumentRef.current = diagramDocument;
      }
      const pendingRevision = sceneRevisionKey(savedElements, appState, style, corners);
      lastSceneRevisionRef.current = pendingRevision;
      void persistProject({
        lastMode: "excalidraw",
        activeProjection: "excalidraw",
        direction,
        excalidrawData: { elements: savedElements, appState: persistedAppState(appState), files },
        excalidrawSource: sourceRef.current,
        ...(style ? { excalidrawStyle: style } : {}),
        ...(corners ? { excalidrawCorners: corners } : {}),
        diagramDocument,
        visualDocument,
      }, true).catch(error => {
        if (error instanceof SceneConflictError) return;
        // saveProject already surfaced the error. Allow a retry without invalidating a newer edit.
        if (lastSceneRevisionRef.current === pendingRevision) lastSceneRevisionRef.current = "";
      });
    });
  }, [direction, options.excalidrawAPI, options.interactionLockRef, persistProject,observeManualScene]);

  const flushAttachmentSnapshot = useCallback(async (signal: AbortSignal, updates: Partial<ProjectRecord> = {}) => {
    signal.throwIfAborted();
    if (!options.excalidrawAPI || !initialSceneReadyRef.current || project?.id !== options.projectId) {
      throw new Error("画布尚未就绪，请稍后重试");
    }
    const api = options.excalidrawAPI;
    const elements = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements();
    cancelPendingSceneSave(elements);
    const files = api.getFiles();
    let savedElements = elements;
    let visualDocument = visualDocumentRef.current;
    let diagramDocument = diagramDocumentRef.current;
    if (visualDocument) {
      visualDocument = syncVisualExcalidrawScene(visualDocument, elements);
      savedElements = stampVisualSceneRevision(elements, visualDocument);
    } else if (diagramDocument) {
      diagramDocument = syncExcalidrawScene(diagramDocument, elements, undefined, nativeEdgeHistoryRef.current);
      if (diagramDocument.projections.excalidraw) {
        diagramDocument.projections.excalidraw.files = files;
        diagramDocument.projections.excalidraw.appState = persistedAppState(api.getAppState());
      }
    }
    const excalidrawData = { elements: savedElements, appState: persistedAppState(api.getAppState()), files };
    await awaitAttachmentWork(() => persistProject({ ...updates, lastMode: "excalidraw", activeProjection: "excalidraw",
      excalidrawData, excalidrawSource: sourceRef.current, visualDocument, diagramDocument, messages: options.messages }, true, signal), signal);
    const snapshot = await awaitAttachmentWork(() => getProject(options.projectId, { signal }), signal);
    signal.throwIfAborted();
    if (JSON.stringify(snapshot.excalidrawData) !== JSON.stringify(excalidrawData)
      || JSON.stringify(snapshot.diagramDocument) !== JSON.stringify(diagramDocument)
      || JSON.stringify(snapshot.visualDocument) !== JSON.stringify(visualDocument)) {
      throw new Error("项目已被其他操作修改，请重新发送附件");
    }
    diagramDocumentRef.current = diagramDocument;
    visualDocumentRef.current = visualDocument;
    return snapshot;
  }, [cancelPendingSceneSave, options.excalidrawAPI, options.messages, options.projectId, persistProject, project?.id]);

  const resumeSceneSave = useCallback(() => {
    const api = options.excalidrawAPI;
    if (!api) return;
    lastSceneRevisionRef.current = "retry-scene-save";
    scheduleProjectSceneSave(api.getSceneElements(), api.getAppState(), api.getFiles());
  }, [options.excalidrawAPI, scheduleProjectSceneSave]);

  // A question about an unchanged drawing is read-only. In particular, SDK
  // hydration/theme defaults on an older draft must not manufacture an AI version.
  const snapshotForNativeTurn = useCallback(async (signal:AbortSignal) => {
    signal.throwIfAborted();
    const api=options.excalidrawAPI;
    if(api && initialSceneReadyRef.current && project?.id===options.projectId && project
      && !diagramDocumentRef.current && !visualDocumentRef.current) {
      const elements=api.getSceneElementsIncludingDeleted();
      const appState=api.getAppState(), files=api.getFiles();
      const matches=(p:ProjectRecord)=>{
        const saved=p.excalidrawData?.elements || [];
        return saved.every((e):e is SceneElement=>typeof e.id==='string' && typeof e.type==='string') && equalNativeSceneContent(elements,saved)
        && (appState.viewBackgroundColor||'#ffffff')===(p.excalidrawData?.appState?.viewBackgroundColor||'#ffffff')
        && (appState.gridSize??null)===(p.excalidrawData?.appState?.gridSize??null)
        && JSON.stringify(files||{})===JSON.stringify(p.excalidrawData?.files||{});
      };
      if(matches(project)){
        const stored=await awaitAttachmentWork(()=>getProject(project.id,{signal}),signal);
        if(projectDraftSession(stored)!==projectDraftSession(project)||!matches(stored))throw new SceneConflictError();
        return stored;
      }
    }
    // Genuine unsaved manual edits still use the original guarded save path.
    return flushAttachmentSnapshot(signal);
  },[project,options.projectId,options.excalidrawAPI,flushAttachmentSnapshot]);

  // Use the same write queue/session guard as autosave. The database patches
  // one message on the latest transcript, and that message+scene commit atomically.
  const toggleChatEdit = useCallback(async(id:string, state:'applied'|'undone')=>{
    const api=options.excalidrawAPI;
    if (!api || !initialSceneReadyRef.current || !projectIdRef.current) throw Error('Canvas not ready');
    const live=api.getSceneElementsIncludingDeleted();
    cancelSceneSave(saveTimerRef);
    const result=await saveProject({toggleChatEdit:{messageId:id,state},
      excalidrawData:{elements:live,appState:persistedAppState(api.getAppState()),files:api.getFiles()}},{strict:true});
    if (!result?.excalidrawData?.elements) throw Error('Canvas changed; try again');
    manualDurableRef.current = manualObservedRef.current;
    return result;
  },[options.excalidrawAPI,saveProject]);

  const resolveChatProposal=useCallback(async(id:string,decision:'confirm'|'cancel')=>{
    const api=options.excalidrawAPI;
    if(!api||!initialSceneReadyRef.current||!projectIdRef.current)throw Error('Canvas not ready');
    const live=api.getSceneElementsIncludingDeleted();
    cancelSceneSave(saveTimerRef);
    const result=await saveProject({resolveChatProposal:{messageId:id,decision},
      excalidrawData:{elements:live,appState:persistedAppState(api.getAppState()),files:api.getFiles()}},{strict:true});
    if(!result)throw Error('Canvas changed; try again');
    if(result.messages?.find(m=>m.id===id)?.nativeEdit){
      sourceRef.current=result.excalidrawSource;
      manualDurableRef.current=manualObservedRef.current;
    }
    return result;
  },[options.excalidrawAPI,saveProject]);

  return {
    resolveChatProposal,
    toggleChatEdit,
    direction,
    acceptAttachmentSnapshot: (updated:ProjectRecord) => {
      acceptProject(updated);
      sourceRef.current = updated.excalidrawSource;
      diagramDocumentRef.current = updated.diagramDocument;
      visualDocumentRef.current = updated.visualDocument;
      cancelPendingSceneSave(updated.excalidrawData?.elements || []);
    },
    sourceRef,
    diagramDocumentRef,
    visualDocumentRef,
    cancelPendingSceneSave,
    flushAttachmentSnapshot, snapshotForNativeTurn,
    resumeSceneSave,
    ignoreSceneSaveRef,
    mermaidCode,
    pendingElementsRef,
    persistProject,
    project,
    projectLoaded,
    sceneReady,
    projectSaving,
    projectSaveError,
    scheduleProjectSceneSave,
    setDirection,
    setMermaidCode,
    setPendingElements,
  };
}

function manualSceneKey(elements: Record<string, unknown>[], state?: Record<string,unknown>) {
  // Selection, zoom, scroll, and tombstone hydration are not authored edits.
  return sceneRevisionKey(elements.filter(e=>!e.isDeleted),{viewBackgroundColor:state?.viewBackgroundColor||'#ffffff'});
}

function sceneRevisionKey(elements: Record<string, unknown>[], appState?: Record<string, unknown>, style?: SceneStyle, corners?: RectCorners): string {
  return elements.map((element) => [
    element.id,
    element.version,
    element.versionNonce,
    element.isDeleted ? 1 : 0,
  ].join(":"))
    .join("|") + JSON.stringify([persistedAppState(appState), style, corners]);
}

function persistedAppState(appState?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!appState) return undefined;
  return {
    viewBackgroundColor: appState.viewBackgroundColor,
    gridSize: appState.gridSize,
    theme: appState.theme,
  };
}
