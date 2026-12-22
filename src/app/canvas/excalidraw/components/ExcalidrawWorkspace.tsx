"use client";

import { exportSceneElements } from "@/lib/export/excalidrawSelection";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";
import { useProjectContext, awaitProjectContextWrites } from "@/lib/hooks/useProjectContext";
import { useInitialDrawing } from '@/lib/hooks/useInitialDrawing';
import { useGenerationDetail } from "@/lib/hooks/useGenerationDetail";
import type { ExcalidrawApi, Message } from "../types";
import { useNativeExcalidrawGeneration } from "../hooks/useNativeExcalidrawGeneration";
import { useExcalidrawProject } from "../hooks/useExcalidrawProject";
import { alignSequenceElements, sequenceParticipantPositions, type ParticipantPositions } from "@/lib/diagram/renderers/excalidraw/sequenceEditing";
import ExcalidrawWorkspaceView from "./ExcalidrawWorkspaceView";
import { syncVisualExcalidrawScene } from "@/lib/visual/syncExcalidraw";
import { stampVisualSceneRevision } from "@/lib/visual/projectScene";
import { toast } from "sonner";
import { useExcalidrawAttachmentTarget } from "../hooks/useExcalidrawAttachmentTarget";
import AttachmentCommitShield from "@/components/attachments/AttachmentCommitShield";
import { useVisualNativeImport } from "../hooks/useVisualNativeImport";
import { useFlowBuild } from "@/lib/flowBuild/useFlowBuild";
import { DRAWING_REASONING_EFFORT } from "@/lib/shared/reasoning";
import { useExcalidrawSceneStyle } from '../hooks/useExcalidrawSceneStyle';

import {projectDraftId,projectDraftSession} from '@/lib/projectDrafts';
import {NativeChatEditError} from '@/lib/excalidraw/native/chatEditAction';

export default function ExcalidrawWorkspace() {
  const { locale, t } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();
  const projectId = searchParams.get("project") || "";
  const flowBuild = useFlowBuild(`excalidraw:${projectId}`);
  const canvasHost = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [nativeEditBusy,setNativeEditBusy]=useState(false);
  const [nativeEditError,setNativeEditError]=useState<{id:string;text:string}>();
  const reasoningEffort = DRAWING_REASONING_EFFORT;
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawApi>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const attachmentLockRef = useRef(false);

  const uiOptions = useMemo(() => ({
    canvasActions: { loadScene: false, export: { saveFileToDisk: false } },
  }), []);

  const projectState = useExcalidrawProject({
    projectId,
    excalidrawAPI,
    messages,
    setMessages,
    interactionLockRef: attachmentLockRef,
  });
  const attachment = useExcalidrawAttachmentTarget({ projectId, project: projectState.project,
    api: excalidrawAPI, ready: projectState.sceneReady, lockRef: attachmentLockRef,
    flush: projectState.flushAttachmentSnapshot, onCommitted:updated => {
      projectState.acceptAttachmentSnapshot(updated);
      setMessages(updated.messages || []);
    } });
  const visualMode = projectState.project?.excalidrawSource !== "native" && Boolean(projectState.project?.visualDocument);
  const nativeImport = useVisualNativeImport({ api: excalidrawAPI, documentRef: projectState.visualDocumentRef,
    lockRef: attachmentLockRef, cancelSave: projectState.cancelPendingSceneSave, resumeSave: projectState.resumeSceneSave, persist: projectState.persistProject });
  const { detailLevel, changeDetailLevel } = useGenerationDetail(projectState.project, projectState.persistProject, "overview");
  useProjectContext(projectState.project);
  const initialData = useMemo(() => ({
    elements: projectState.project?.excalidrawSource !== "native" && !projectState.project?.visualDocument
      && projectState.project?.diagramDocument?.projections.excalidraw?.elements?.length
      ? projectState.project.diagramDocument.projections.excalidraw.elements
      : projectState.project?.excalidrawData?.elements || [],
    files: projectState.project?.excalidrawSource !== "native" && !projectState.project?.visualDocument && projectState.project?.diagramDocument?.projections.excalidraw?.files
      || projectState.project?.excalidrawData?.files,
    appState: {
      gridSize: undefined,
      viewBackgroundColor: projectState.project?.excalidrawData?.appState?.viewBackgroundColor || "#ffffff",
      currentItemFontFamily: 5,
      currentItemRoughness: 1,
      currentItemStrokeWidth: 2,
    },
  // Excalidraw consumes initialData only once, on mount.
  }), [projectState.project]);
  const sceneStyle = useExcalidrawSceneStyle({ api: excalidrawAPI, project: projectState.project,
    ready: projectState.sceneReady, disabled: isChatLoading || visualMode, lockRef: attachmentLockRef,
    canvasHost, flush: projectState.flushAttachmentSnapshot });
  const { reconcile: reconcileStyle, valueRef: sceneStyleValue, cornersRef: sceneCornersValue } = sceneStyle;
  const generation = useNativeExcalidrawGeneration({
    en: locale === "en",
    sceneStyle: sceneStyle.value,
    rectCorners: sceneStyle.corners,
    adoptGeneratedAppearance: sceneStyle.adoptGeneratedAppearance,
    projectId: projectState.project?.id || projectId,
    recoveryProject: projectState.project,
    recoveryReady: projectState.projectLoaded && projectState.sceneReady && Boolean(excalidrawAPI),
    flowBuild: flowBuild.controller,
    interactionLockRef: attachmentLockRef,
    flushSnapshot: projectState.flushAttachmentSnapshot,
    sourceRef: projectState.sourceRef,
    abortControllerRef,
    cancelPendingSceneSave: projectState.cancelPendingSceneSave,
    diagramDocumentRef: projectState.diagramDocumentRef,
    visualDocumentRef: projectState.visualDocumentRef,
    detailLevel,
    excalidrawAPI,
    ignoreSceneSaveRef: projectState.ignoreSceneSaveRef,
    inputValue,
    messages,
    reasoningEffort,
    isChatLoading,
    persistProject: projectState.persistProject,
    setInputValue,
    setIsChatLoading,
    setMessages,
  });
  const { handleGenerateFromPrompt, handleSendMessage } = generation;

  const toggleReplyEdit = async (id:string) => {
    const api=excalidrawAPI,msg=messages.find(m=>m.id===id);
    if (!api||!msg?.nativeEdit||!projectState.project||attachmentLockRef.current||isChatLoading||abortControllerRef.current) return;
    attachmentLockRef.current=true;projectState.ignoreSceneSaveRef.current=true;
    setNativeEditBusy(true);setNativeEditError(undefined);
    const viewModeEnabled=Boolean(api.getAppState().viewModeEnabled);
    api.updateScene({appState:{viewModeEnabled:true},captureUpdate:'NEVER'});
    let saved=false;
    try {
      const next=await projectState.toggleChatEdit(id,msg.nativeEdit.state);
      api.updateScene({elements:structuredClone(next.excalidrawData!.elements),captureUpdate:'IMMEDIATELY'});
      projectState.cancelPendingSceneSave(api.getSceneElementsIncludingDeleted());
      setMessages(next.messages||[]);saved=true;
    } catch(error) {
      const conflict=error instanceof NativeChatEditError && error.code==='conflict';
      setNativeEditError({id,text:locale==='en'
        ? conflict?'These items or their connections have changed. Your newer work was kept.':'Could not safely change this drawing. Nothing was overwritten.'
        : conflict?'相关图元或连接后来改过，已保留新修改，没有覆盖。':'这次操作未能安全完成，原图没有被覆盖。'});
    } finally {
      api.updateScene({appState:{viewModeEnabled},captureUpdate:'NEVER'});
      projectState.ignoreSceneSaveRef.current=false;attachmentLockRef.current=false;setNativeEditBusy(false);
      if(!saved)projectState.resumeSceneSave();
    }
  };

  const resolveReplyProposal=async(id:string,decision:'confirm'|'cancel')=>{
    const api=excalidrawAPI,msg=messages.find(m=>m.id===id);
    if(!api||msg?.nativeEditProposal?.state!=='pending'||!projectState.project||attachmentLockRef.current||isChatLoading||abortControllerRef.current)return;
    attachmentLockRef.current=true;projectState.ignoreSceneSaveRef.current=true;
    setNativeEditBusy(true);setNativeEditError(undefined);
    const viewModeEnabled=Boolean(api.getAppState().viewModeEnabled);
    api.updateScene({appState:{viewModeEnabled:true},captureUpdate:'NEVER'});
    let applied=false;
    try{
      const next=await projectState.resolveChatProposal(id,decision);
      const resolved=next.messages?.find(m=>m.id===id);
      if(decision==='confirm'&&resolved?.nativeEdit&&next.excalidrawData?.elements){
        api.updateScene({elements:structuredClone(next.excalidrawData.elements),captureUpdate:'IMMEDIATELY'});
        projectState.cancelPendingSceneSave(api.getSceneElementsIncludingDeleted());applied=true;
      }
      setMessages(next.messages||[]);
    }catch(error){
      setNativeEditError({id,text:locale==='en'
        ?'This proposal could not be safely applied. The drawing was not changed. Please reload or send the request again.'
        :'这份修改无法安全应用，画布未更改。请刷新或重新发送请求。'});
    }finally{
      api.updateScene({appState:{viewModeEnabled},captureUpdate:'NEVER'});
      projectState.ignoreSceneSaveRef.current=false;attachmentLockRef.current=false;setNativeEditBusy(false);
      if(!applied)projectState.resumeSceneSave();
    }
  };

  useInitialDrawing({ project: projectState.project, mode: 'excalidraw', generate: handleGenerateFromPrompt,
    ready: projectState.projectLoaded && projectState.sceneReady && Boolean(excalidrawAPI), restorePrompt: prompt=>setInputValue(current=>current.trim()?current:prompt) });

  const scheduleSaveRef = useRef(projectState.scheduleProjectSceneSave);
  const sequencePositionsRef = useRef<ParticipantPositions>(new Map());
  scheduleSaveRef.current = projectState.scheduleProjectSceneSave;
  const handleSceneChange = useCallback((elements: readonly any[], appState: any, files: any) => {
    if (!Array.isArray(elements)) return;
    const current = [...elements];
    const document = projectState.diagramDocumentRef.current;
    const aligned = document?.kind === "sequence" && !projectState.ignoreSceneSaveRef.current
      ? alignSequenceElements(document, current, sequencePositionsRef.current)
      : current;
    sequencePositionsRef.current = sequenceParticipantPositions(aligned);
    const styled = projectState.ignoreSceneSaveRef.current ? { elements: aligned, background: undefined } : reconcileStyle(aligned, appState);
    const state = styled.background ? { ...appState, viewBackgroundColor: styled.background } : appState;
    if (styled.elements !== current || styled.background) excalidrawAPI?.updateScene({ elements: styled.elements,
      ...(styled.background ? { appState: { viewBackgroundColor: styled.background } } : {}), captureUpdate: "NEVER" });
    scheduleSaveRef.current(styled.elements, state, files, sceneStyleValue.current, sceneCornersValue.current);
  }, [excalidrawAPI, projectState.diagramDocumentRef, projectState.ignoreSceneSaveRef, reconcileStyle, sceneStyleValue, sceneCornersValue]);

  const handleReset = useCallback(async () => {
    const api=excalidrawAPI;
    if (!api || visualMode || isChatLoading || attachmentLockRef.current || abortControllerRef.current) return;
    const original=api.getSceneElementsIncludingDeleted();
    const viewModeEnabled=Boolean(api.getAppState().viewModeEnabled);
    attachmentLockRef.current=true;
    projectState.ignoreSceneSaveRef.current=true;
    setNativeEditBusy(true);
    projectState.cancelPendingSceneSave(original);
    api.updateScene({appState:{viewModeEnabled:true},captureUpdate:'NEVER'});
    let committed=false;
    try {
      // Reset is destructive. Preserve the visible scene until IndexedDB has
      // actually committed the clear; a quota/session error must not blank it.
      await projectState.persistProject({
        lastMode:"excalidraw",excalidrawSource:"native",direction:projectState.direction,prompt:inputValue,
        excalidrawData:{elements:[],appState:{viewBackgroundColor:api.getAppState().viewBackgroundColor||'#ffffff'}},
      },true);
      api.updateScene({elements:[],appState:{selectedElementIds:{},selectedGroupIds:{},editingGroupId:null},captureUpdate:'IMMEDIATELY'});
      projectState.cancelPendingSceneSave(api.getSceneElementsIncludingDeleted());
      projectState.diagramDocumentRef.current=undefined;
      projectState.sourceRef.current="native";
      committed=true;
    } catch {
      // useProjectPersistence already reports the failure. No rollback of
      // user data is necessary because the canvas hasn't been cleared.
    } finally {
      api.updateScene({appState:{viewModeEnabled},captureUpdate:'NEVER'});
      projectState.ignoreSceneSaveRef.current=false;
      attachmentLockRef.current=false;
      setNativeEditBusy(false);
      if(!committed)projectState.resumeSceneSave();
    }
  }, [excalidrawAPI, inputValue, isChatLoading, projectState, visualMode]);

  const handleExportPNG = useCallback(async (selectedOnly = false) => {
    if (!excalidrawAPI) return;
    try {
      const { exportToBlob } = await import("@excalidraw/excalidraw");
      const blob = await exportToBlob({
        elements: exportSceneElements(excalidrawAPI.getSceneElements(), selectedOnly ? excalidrawAPI.getAppState().selectedElementIds : undefined),
        appState: { viewBackgroundColor: excalidrawAPI.getAppState().viewBackgroundColor, exportBackground: true },
        files: excalidrawAPI.getFiles(),
        mimeType: "image/png",
      });
      downloadBlob(blob, `autoflow_${Date.now()}.png`);
    } catch (error) {
      console.error("导出PNG失败", error);
      toast.error("PNG 导出失败，请重试");
    }
  }, [excalidrawAPI]);

  const handleExportSVG = useCallback(async (selectedOnly = false) => {
    if (!excalidrawAPI) return;
    try {
      const { exportToSvg } = await import("@excalidraw/excalidraw");
      const elements=exportSceneElements(excalidrawAPI.getSceneElements(), selectedOnly ? excalidrawAPI.getAppState().selectedElementIds : undefined);
      const {nativeMotionTargets}=await import('@/lib/svgMotion/native');
      const {renderMotionScene}=await import('../motionSceneSvg');
      const svg = nativeMotionTargets(elements as never).length
        ?(await renderMotionScene(elements as never,excalidrawAPI.getAppState(),excalidrawAPI.getFiles(),true,excalidrawAPI.getSceneElements())).svg
        :await exportToSvg({
        elements,
        appState: { viewBackgroundColor: excalidrawAPI.getAppState().viewBackgroundColor, exportBackground: true },
        files: excalidrawAPI.getFiles(),
      });
      downloadBlob(new Blob([svg.outerHTML], { type: "image/svg+xml" }), `autoflow_${Date.now()}.svg`);
    } catch (error) {
      console.error("导出SVG失败", error);
      toast.error("SVG 导出失败，请重试");
    }
  }, [excalidrawAPI]);

  const handleExportNative = useCallback(() => {
    if (!excalidrawAPI) return;
    const visual = projectState.visualDocumentRef.current;
    const elements = excalidrawAPI.getSceneElements();
    let stamped = elements;
    try { if (visualMode && visual) {
      stamped = stampVisualSceneRevision(elements, syncVisualExcalidrawScene(visual, elements));
    }
    } catch {
      toast.error("当前画布包含暂不支持的元素，无法导出可编辑文件");
      return;
    }
    const scene = { type: "excalidraw", version: 2, source: "AutoFlow",
      elements: stamped,
      appState: { viewBackgroundColor: excalidrawAPI.getAppState().viewBackgroundColor }, files: excalidrawAPI.getFiles() };
    downloadBlob(new Blob([JSON.stringify(scene, null, 2)], { type: "application/json" }),
      `${(projectState.project?.name || "autoflow").replace(/[\\/:*?"<>|]/g, "-")}.excalidraw`);
  }, [excalidrawAPI, projectState.project?.name, projectState.visualDocumentRef, visualMode]);

  const persistProject = projectState.persistProject;
  const renameCurrentProject = useCallback(async (name: string) => {
    await persistProject({ name }, true);
  }, [persistProject]);

  return (
    <>
    <ExcalidrawWorkspaceView
      flowBuild={flowBuild.controller}
      sceneStyle={sceneStyle.value}
      onSceneStyleChange={sceneStyle.choose}
      styleBusy={sceneStyle.busy}
      rectCorners={sceneStyle.corners}
      onRectCornersChange={sceneStyle.chooseCorners}
      onBeforeDraftSwitch={async()=>{
        if(attachmentLockRef.current || isChatLoading)throw new Error('正在处理当前画布，请完成或取消后再切换图稿');
        const signal=new AbortController().signal;
        await awaitProjectContextWrites(projectId,signal);
        return projectState.flushAttachmentSnapshot(signal);
      }}
      canvasHost={canvasHost}
      assistantProps={{
        onMessagesChange: setMessages,
        onNativeEditAction: toggleReplyEdit,
        onNativeProposalAction:resolveReplyProposal,
        nativeEditDraftSession:projectState.project?projectDraftSession(projectState.project):null,
        nativeEditBusy: nativeEditBusy || isChatLoading,
        nativeEditError,
        nativeEditDraftId: projectState.project && projectDraftId(projectState.project) || undefined,
        projectId,
        mode: "excalidraw",
        direction: projectState.direction,
        canvasHasContent: Boolean(excalidrawAPI?.getSceneElements().some((element: any) => !element.isDeleted)),
        attachmentTarget: attachment.target,
        detailLevel,
        onDetailLevelChange: changeDetailLevel,
        messages,
        inputValue,
        isChatLoading,
        disabled: !projectState.sceneReady || !excalidrawAPI || nativeEditBusy,
        showImagesInChat: true,
        onInputChange: setInputValue,
        onContextMessage: (content) => setMessages((previous) => [...previous, { role: "assistant", content }]),
        onCancel: generation.cancelGeneration,
        cancelDisabled: generation.isCommitting,
        reasoning: generation.reasoning,
        reasoningEffort,
        onSendMessage: handleSendMessage,
        onKeyDown: (event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void handleSendMessage();
          }
        },
        fileInputId: "excalidraw-file-upload-input",
      }}
      excalidrawAPI={setExcalidrawAPI}
      initialData={initialData}
      locale={locale}
      onChange={handleSceneChange}
      onExportPNG={handleExportPNG}
      onExportSVG={handleExportSVG}
      onExportNative={handleExportNative}
      onImportNative={nativeImport.importFile}
      onGoHome={() => {
        if (attachmentLockRef.current || isChatLoading || abortControllerRef.current) {
          toast.info(locale==='en'?'Please wait for the current operation to finish.':'请等待当前操作完成后再返回。');
          return;
        }
        if (!projectState.sceneReady || !excalidrawAPI || !projectState.project) { router.push("/"); return; }
        const api=excalidrawAPI, previousView=Boolean(api.getAppState().viewModeEnabled);
        attachmentLockRef.current=true;
        setNativeEditBusy(true);
        api.updateScene({appState:{viewModeEnabled:true},captureUpdate:'NEVER'});
        void (async()=>{
          try {
            const signal=new AbortController().signal;
            await awaitProjectContextWrites(projectId,signal);
            await projectState.flushAttachmentSnapshot(signal);
            // Keep the old editor read-only until navigation unmounts it.
            router.push("/");
          } catch(error) {
            api.updateScene({appState:{viewModeEnabled:previousView},captureUpdate:'NEVER'});
            attachmentLockRef.current=false;setNativeEditBusy(false);
            projectState.resumeSceneSave();
            toast.error(locale==='en'?'Could not save the drawing. You are still in the editor.':'保存绘图失败，已留在当前编辑器。');
          }
        })();
      }}
      onRename={renameCurrentProject}
      onReset={handleReset}
      project={projectState.project}
      projectLoaded={projectState.projectLoaded}
      sceneReady={projectState.sceneReady && Boolean(excalidrawAPI)}
      projectSaving={projectState.projectSaving || nativeImport.busy}
      projectSaveError={projectState.projectSaveError}
      visualMode={visualMode}
      t={t}
      uiOptions={uiOptions}
    />
    <AttachmentCommitShield phase={attachment.phase} en={locale === "en"} onCancel={attachment.cancel} onReopen={attachment.reopen} />
    {nativeImport.busy && <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/60" role="status">{locale === "en" ? "Importing editable file…" : "正在导入可编辑文件…"}</div>}
    </>
  );
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
