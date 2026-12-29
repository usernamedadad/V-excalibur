"use client";
import { nativeGenerationTimeoutMs, type ReasoningEffort } from "@/lib/shared/reasoning";
import { modelFetch } from "@/lib/modelConfig";
import { generationResponseError } from '@/lib/generationResponseError';
import { availableLibraryItems } from "@/lib/excalidraw/library/personal";
import {usedLibraryItems} from '@/lib/excalidraw/library/activity';
import type {LibraryToolCall} from '@/lib/shared/libraryActivity';
import { needsDiagramLibrary, needsLibraryLookup } from '@/lib/excalidraw/library/subjectPlanning';
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { readDrawingPreferences } from '@/lib/drawingPreferences';
import { composeDrawingPrompt } from '@/lib/savedInstructions';
import { instructionFor, finishInstruction } from '@/lib/stores/instructionStore';
import { useChatStore } from "@/lib/stores/chatStore";
import { sceneEditSignature, storedSceneRevision } from "@/lib/diagram/planning/draftScene";
import { createGenerationDeadline } from "@/lib/diagram/planning/generationDeadline";
import { nativeRepairContext, assertRepairResult } from "@/lib/excalidraw/native/repairContext";
import { NativeDesign, type SceneElement } from "@/lib/excalidraw/native/design";
import { NativeSceneConverter } from "@/lib/excalidraw/native/convert";
import { resolveNativeDrawingStyle } from '@/lib/excalidraw/native/drawingStyle';
import { NativePreview } from "@/lib/excalidraw/native/preview";
import {NativePreviewQueue} from '@/lib/excalidraw/native/previewQueue';
import {nativeFailure,nativeFailureMessage,type NativeFailure} from '@/lib/excalidraw/native/failure';
import {previewFitsViewport} from '@/lib/excalidraw/native/previewViewport';
import {currentComposition} from "@/lib/excalidraw/composition/document";
import { recordSchema, type NativeEvent, type NativeTiming,type NativeGenerationContext } from "@/lib/excalidraw/native/protocol";
import { readSse } from "@/lib/excalidraw/native/sse";
import type { DiagramDocument, DiagramDetailLevel } from "@/lib/diagram/ir/types";
import type { VisualDocument } from "@/lib/visual/types";
import type { FlowBuildController } from "@/lib/flowBuild/controller";
import type { ProjectRecord } from "@/lib/projectApi";
import type { ExcalidrawApi, Message } from "../types";
import { applySceneAppearance, unstyleAppearance } from '@/lib/excalidraw/style/appearance';
import { isStyleDecoration, type StyleElement } from '@/lib/excalidraw/style/metadata';
import type { RectCorners } from '@/lib/excalidraw/style/corners';
import { profiles, type SceneStyle } from '@/lib/excalidraw/style/profiles';
import {createNativeChatEdit} from '@/lib/excalidraw/native/chatEditAction';
import {createNativeChatProposal} from '@/lib/excalidraw/native/chatEditProposal';
import {assessDestructiveEdit} from '@/lib/excalidraw/native/destructiveEditPolicy';
import {projectDraftId,projectDraftSession} from '@/lib/projectDrafts';
import {clearNativePrompt,interruptedNativePrompt,nativePromptSessionStorage,rememberNativePrompt} from '@/lib/excalidraw/native/interruptedPrompt';
import { requestsIndependentDraft } from '@/lib/excalidraw/native/draftIntent';
import {directDelete,directDeleteEvents,deleteClarification} from '@/lib/excalidraw/native/deleteIntent';
import { planEdits } from '@/lib/excalidraw/native/editPlan';

interface Options {
  en: boolean;
  sceneStyle?: SceneStyle;
  rectCorners?: RectCorners;
  adoptGeneratedAppearance: (style: SceneStyle, corners: RectCorners, paper: string) => void;
  projectId: string;
  recoveryProject?: ProjectRecord | null;
  recoveryReady: boolean;
  flowBuild: FlowBuildController;
  abortControllerRef: React.MutableRefObject<AbortController | null>;
  interactionLockRef: React.MutableRefObject<boolean>;
  cancelPendingSceneSave: (elements: any[]) => void;
  flushSnapshot: (signal: AbortSignal) => Promise<ProjectRecord>;
  diagramDocumentRef: React.MutableRefObject<DiagramDocument | undefined>;
  visualDocumentRef: React.MutableRefObject<VisualDocument | undefined>;
  sourceRef: React.MutableRefObject<ProjectRecord["excalidrawSource"]>;
  detailLevel: DiagramDetailLevel;
  excalidrawAPI: ExcalidrawApi;
  ignoreSceneSaveRef: React.MutableRefObject<boolean>;
  inputValue: string;
  messages: Message[];
  reasoningEffort: ReasoningEffort;
  isChatLoading: boolean;
  persistProject: (updates: Record<string, any>, strict?: boolean, signal?: AbortSignal) => Promise<void>;
  setInputValue: (value: string) => void;
  setIsChatLoading: (loading: boolean) => void;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
}

const PREVIEW_INTERVAL_MS = 160;

function versionReplacement(elements: SceneElement[], original: readonly SceneElement[]) {
  if (!original.length) return elements;
  const originalById = new Map(original.map(element => [element.id, element]));
  return elements.map(element => {
    const previous = originalById.get(element.id);
    if (!previous) return element;
    // A fresh diagram can reuse IDs. Excalidraw needs a different nonce to record the replacement in undo history.
    return {
      ...element,
      version: Math.max(Number(element.version ?? 0), Number(previous.version ?? 0)) + 1,
      versionNonce: (Number(previous.versionNonce ?? 0) + 1) % 2_147_483_647,
    };
  });
}

export function useNativeExcalidrawGeneration(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const mounted = useRef(true);
  const unloading = useRef(false);
  const committing = useRef<AbortController | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const [reasoning, setReasoning] = useState({text: "", streaming: false});
  useEffect(() => {
    mounted.current = true;
    unloading.current = false;
    const markUnloading = () => { unloading.current = true; };
    window.addEventListener("beforeunload", markUnloading);
    window.addEventListener("pagehide", markUnloading);
    return () => {
      mounted.current = false;
      window.removeEventListener("beforeunload", markUnloading);
      window.removeEventListener("pagehide", markUnloading);
      latest.current.abortControllerRef.current?.abort();
    };
  }, [options.projectId]);

  const recoveredScope = useRef<string | null>(null);
  // Recover only the submitted text after an interrupted page, never a preview
  // or an automatic provider retry. A durable reply already in the project wins.
  useEffect(() => {
    const current = latest.current, project = current.recoveryProject;
    if (!current.recoveryReady || !project || current.abortControllerRef.current || current.isChatLoading) return;
    const scope = JSON.stringify([project.id, projectDraftSession(project)]);
    if (recoveredScope.current === scope) return;
    recoveredScope.current = scope;
    const interrupted = interruptedNativePrompt(nativePromptSessionStorage(), project);
    if (!interrupted) return;
    if (!current.inputValue.trim()) current.setInputValue(interrupted.prompt);
    const userId=interrupted.runId+':user',replyId=interrupted.runId+':assistant';
    current.setMessages(previous => {
      if (previous.some(message=>message.id===replyId&&!message.pending)) return previous;
      const next=previous.filter(message=>!message.pending);
      if (!next.some(message=>message.id===userId)) next.push({id:userId,role:'user',content:interrupted.prompt});
      next.push({id:replyId,role:'assistant',content:current.en
        ? 'The previous request was interrupted before completion. Your drawing is unchanged. You can retry the same prompt.'
        : '上次请求在完成前中断，原画布未更改。可以重新发送之前的提示词。'});
      return next;
    });
  }, [options.recoveryProject, options.recoveryReady, options.isChatLoading]);

  const run = useCallback(async (prompt: string, mode: "generate" | "edit") => {
    const current = latest.current;
    const api = current.excalidrawAPI;
    if (!api || current.abortControllerRef.current || current.interactionLockRef.current) return;
    const instruction = instructionFor(current.projectId, 'excalidraw');
    const controller = new AbortController();
    current.abortControllerRef.current = controller;
    setIsCommitting(false);
    setReasoning({text: "", streaming: true});
    const runId = crypto.randomUUID();
    // Session storage survives reload of this tab but cannot leak a request
    // into a new independent draft or another project. No scene is stored here.
    if (current.recoveryProject) rememberNativePrompt(nativePromptSessionStorage(), current.recoveryProject, runId, prompt);
    const ticket = current.flowBuild.reserve();
    current.flowBuild.beginLive(ticket);
    const timing: NativeTiming = { requestedAt: Date.now() };
    const original = structuredClone(api.getSceneElementsIncludingDeleted());
    const originalState = { ...api.getAppState() };
    const originalDocument = current.diagramDocumentRef.current;
    const originalVisualDocument = current.visualDocumentRef.current;
    const originalSource = current.sourceRef.current;
    let signature = sceneEditSignature(api.getSceneElements());
    let previewVisible = false;
    let clearedSelection = false;
    let committedDrawing = false;
    const clearSelection = {selectedElementIds:{},selectedGroupIds:{},editingGroupId:null};
    const restoreSelection = {selectedElementIds: {...originalState.selectedElementIds}, selectedGroupIds: {...originalState.selectedGroupIds}, editingGroupId: originalState.editingGroupId};
    let previewFailure: unknown;
    let failureContext:NativeFailure|undefined, generationContext:NativeGenerationContext|undefined;
    let outcomeStage:'model'|'render'|'save'='model';
    const previewQueue=new NativePreviewQueue(PREVIEW_INTERVAL_MS,error=>{
      if(controller.signal.aborted||!live())return;
      previewFailure=error;controller.abort();
    });
    const notes: string[] = [];
    let partialNote = "";
    let sourceText = '', sourcePublishedAt = 0, currentProgress = '';
    let correcting = false, correctedNote = '';
    const previousAttempts: Array<{ reason: string; records: unknown[];sourceTail:string;diagnostic?:NativeFailure }> = [];
    const records: unknown[] = [];
    let libraryCalls:LibraryToolCall[]=[];
    const live = () => mounted.current && latest.current.projectId === current.projectId
      && current.abortControllerRef.current === controller;
    const assertLive = (verifyScene = true) => {
      controller.signal.throwIfAborted();
      if (!live()) throw new DOMException("Stale generation", "AbortError");
      if (verifyScene && sceneEditSignature(api.getSceneElements()) !== signature) throw new Error("画布已被其他操作修改，未覆盖当前内容");
    };
    const status = (text: string) => {
      if (!live()) return;
      currentProgress = text;
      current.setMessages(previous => [...previous.filter(message => !message.pending),
        { role: "assistant", content: notes.length ? notes.join("\n\n") : partialNote, progress: text, pending: true,
          ...(libraryCalls.length?{libraryActivity:{calls:libraryCalls,used:[]}}:{}),
          ...(sourceText ? { code: sourceText, codeLanguage: 'Excalidraw stream' } : {}) }]);
    };
    // Freeze the transcript at submission; pending stream messages must never
    // replace this durable user/result pair after a refresh or a draft switch.
    const beforeTurn = current.messages.filter(m => !m.pending);
    const userTurn: Message = {id: runId+':user', role: 'user', content: prompt};
    current.setIsChatLoading(true);
    current.setInputValue("");
    current.setMessages([...beforeTurn, userTurn]);
    const deadline = createGenerationDeadline(controller, nativeGenerationTimeoutMs(current.reasoningEffort));
    try {
      status(current.en ? "Preparing your request" : "正在准备请求");
      const snapshot = await current.flushSnapshot(controller.signal);
      assertLive();
      current.interactionLockRef.current = true;
      current.ignoreSceneSaveRef.current = true;
      current.cancelPendingSceneSave(original);
      clearedSelection = mode === 'generate';
      api.updateScene({ appState: { viewModeEnabled: true, ...(clearedSelection ? clearSelection : {}) }, captureUpdate: "NEVER" });
      const selected = originalState.selectedElementIds || {};
      const explicitIds = mode === "edit" ? Object.keys(selected).filter(id => selected[id]
        && !original.some((element: SceneElement) => element.id === id && isStyleDecoration(element))) : [];
      const base = mode === "edit" ? unstyleAppearance(original as StyleElement[]).filter(element => !element.isDeleted) : [];
      // Replies belong to the originating draft. They never carry a scene patch,
      // create a version, consume a one-shot drawing instruction, or publish Undo.
      const saveReply = async (text: string, proposal?: ReturnType<typeof createNativeChatProposal>) => {
        if (typeof text !== 'string' || !text.trim()) throw new Error(current.en ? 'The reply was incomplete. The drawing was kept.' : '回复未完成，画布未改动。');
        previewQueue.invalidate();
        await previewQueue.settle();
        assertLive();
        if (previewVisible) {
          api.updateScene({elements:original,appState:{viewBackgroundColor:originalState.viewBackgroundColor,...restoreSelection,
            scrollX:originalState.scrollX,scrollY:originalState.scrollY,zoom:originalState.zoom},captureUpdate:'NEVER'});
          current.cancelPendingSceneSave(original);
          signature=sceneEditSignature(api.getSceneElements());
          previewVisible=false;
        } else if (clearedSelection) {
          api.updateScene({appState:restoreSelection,captureUpdate:'NEVER'});
        }
        outcomeStage='save';
        deadline.dispose();
        committing.current=controller;
        setIsCommitting(true);
        const turn: Message[]=[...beforeTurn,userTurn,{id:runId+':assistant',role:'assistant',content:text.trim(),...(proposal?{nativeEditProposal:proposal}:{})}];
        await current.persistProject({messages:turn,expectedDraftSessionId:projectDraftSession(snapshot),
          expectedSceneRevision:storedSceneRevision(snapshot)},true,controller.signal);
        clearNativePrompt(nativePromptSessionStorage(),current.projectId,runId);
        if (live()) current.setMessages(turn);
      };
      const noChange = () => current.en ? 'No changes were made to the drawing.' : '画布未改动。';
      const deletion=directDelete(prompt,base,explicitIds);
      if(deletion?.kind==='clarify'){
        await saveReply(deleteClarification(deletion.why,current.en));
        return;
      }
      const hasLocks = base.some(element => element.locked);
      const preferences = readDrawingPreferences();
      const useDefaults = mode === 'generate' && original.length === 0
        && !snapshot.excalidrawOriginalBackground && !originalDocument && !originalVisualDocument;
      const currentStyle = current.sceneStyle || 'original';
      const drawingStyle = resolveNativeDrawingStyle({prompt, preset:useDefaults ? preferences.style : currentStyle,
        instruction:instruction?.text, preference:preferences.instructions});
      const corners = useDefaults ? preferences.corners : current.rectCorners || 'original';
      const originalPaper = snapshot.excalidrawOriginalBackground || originalState.viewBackgroundColor || '#ffffff';
      const adoptStyle = (edit: boolean) => !edit && (useDefaults || drawingStyle.style !== currentStyle);
      const paperFor = (edit: boolean) => adoptStyle(edit)
        ? drawingStyle.style === 'original' ? originalPaper : profiles[drawingStyle.style].paper : originalState.viewBackgroundColor;
      const present = (elements: SceneElement[], edit: boolean) =>
        applySceneAppearance(elements as StyleElement[], edit ? currentStyle : drawingStyle.style, corners, originalPaper);
      const repair = deletion ? {issues:[],scope:deletion.ids,repairing:false} : nativeRepairContext(base, prompt, explicitIds);
      const selectedIds = repair.scope;
      const lookup = mode === 'generate' && !base.length ? needsDiagramLibrary : needsLibraryLookup;
      const libraryCatalogue = lookup(prompt) || needsLibraryLookup(preferences.instructions) || needsLibraryLookup(instruction?.text || '');
      // Matching local metadata costs no model turn. Even ordinary drawings can
      // reuse a suitable object without the user having to ask for the library.
      const libraryItems = deletion ? [] : await availableLibraryItems([prompt, instruction?.text].filter(Boolean).join('\n'), base, { catalogue: libraryCatalogue });
      assertLive();
      let action: "create" | "replace" | "edit" = mode === "edit" ? "edit" : "create";
      let design = new NativeDesign(base, selectedIds, libraryItems.map(item => item.libraryItemId));
      const createConverter = (draft: NativeDesign) => new NativeSceneConverter(draft, prompt, drawingStyle.lineStyle,
        { preserveComposition: mode === 'generate' && !base.length });
      let converter = createConverter(design);
      const preview = new NativePreview();
      const publishPreview = async (render:()=>Promise<SceneElement[]>,edit:boolean,isCurrent:()=>boolean) => {
        // The compiler can temporarily lack data needed to lay out this draft.
        const draft = await render().catch(() => undefined);
        if(!isCurrent())return;
        assertLive();
        if (!draft || (!draft.length && !edit)) return;
        const elements = preview.accept(present(draft, edit), edit ? original : []);
        if (!elements) return;
        api.updateScene({ elements, appState: {viewBackgroundColor:paperFor(edit), ...(!edit ? clearSelection : {})}, captureUpdate: 'NEVER' });
        timing.firstPreviewAt ??= Date.now();
        timing.previewFrames=(timing.previewFrames||0)+1;
        signature = sceneEditSignature(api.getSceneElements());
        const firstPreview = !previewVisible;
        previewVisible = true;
        if (!edit) {
          const {getCommonBounds}=await import('@excalidraw/excalidraw');
          if(!isCurrent())return;
          assertLive();
          if(firstPreview||!previewFitsViewport(getCommonBounds(elements as never),api.getAppState()))
            api.scrollToContent(elements, { fitToContent: true, viewportZoomFactor: 0.85, animate: false });
        }
      };
      const schedulePreview = (render = () => converter.render(), edit = action === 'edit') => {
        // Only the completed edit plan knows which changes are safe to preview.
        if (edit || hasLocks) return;
        previewQueue.schedule(isCurrent=>publishPreview(render,edit,isCurrent));
      };
      const remoteEvents=async function*():AsyncGenerator<NativeEvent>{
        const response = await modelFetch("/api/excalidraw/stream", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ replySupported:true, conversation:beforeTurn.slice(-6).map(({role,content}) => ({role,content:content.slice(0,2000)})), projectId: current.projectId, runId, mode, selectedIds, elements: base, availableLibraryItems: libraryItems,libraryCatalogue,
            baseRevision: sceneEditSignature(snapshot.excalidrawData?.elements || []),
            prompt: composeDrawingPrompt(prompt, useChatStore.getState().contextSources, preferences.instructions, instruction, 60_000), intentPrompt: prompt,
            reasoningEffort: current.reasoningEffort,nativeComposition:mode==='edit'?currentComposition(base,snapshot.nativeComposition):null }),
        });
        if (!response.ok || !response.body) throw await generationResponseError(response);
        for await(const row of readSse(response.body,controller.signal))yield JSON.parse(row) as NativeEvent;
      };
      const events=deletion ? directDeleteEvents(deletion.ids,snapshot.draftTitle?.trim().slice(0,120) || 'Drawing') : remoteEvents();
      let completed = false;
      for await (const event of events) {
        assertLive(!['source-delta', 'note-delta', 'reasoning-delta','library-tool'].includes(event.type));
        if (event.type === "error") {failureContext=event.diagnostic;throw new Error(event.message);}
        if (event.type === 'reply') {
          await saveReply(event.text);
          completed=true;
          break;
        }
        if (event.type === "started") {
          if (event.runId !== runId) throw new Error("生成请求标识不匹配");
          status(current.en ? "Waiting for the model" : "模型请求已发出，等待实际输出");
        } else if(event.type==='context'){
          generationContext=event.context;
        } else if(event.type==='title'){
          design.title=event.title;
          if(!correcting&&design.changes.size)schedulePreview();
        } else if(event.type==='library-tool'){
          libraryCalls=[...libraryCalls.filter(call=>call.id!==event.call.id),event.call];
          status(event.call.state==='running'?'正在查询素材库':'素材查询完成，继续绘制');
        } else if (event.type === "composition") {
          design.composition = event.plan;
          design.title = event.plan.title;
          current.flowBuild.applyLive(ticket);
          status('已组织图中主体与关系，正在生成图表');
          schedulePreview();
        } else if (event.type === "first-token") {
          timing.firstTokenAt = Date.now();
          current.flowBuild.receiveLive(ticket);
          status(current.en ? "Receiving the drawing" : "模型已开始输出");
        } else if (event.type === "reasoning-delta") {
          setReasoning(previous => ({text: (previous.text + event.text).slice(-60_000), streaming: true}));
        } else if (event.type === 'source-delta') {
          sourceText = (sourceText + event.text).slice(-64_000);
          // Keep React and the canvas responsive when a provider emits tiny chunks.
          if (Date.now() - sourcePublishedAt >= 100) { sourcePublishedAt = Date.now(); status(currentProgress); }
        } else if (event.type === "note-delta") {
          if (!correcting) { partialNote += event.text; status("模型正在输出设计说明"); }
        } else if (event.type === 'generation-reset') {
          previewQueue.invalidate();
          previousAttempts.push({ reason: event.reason, records: [...records],sourceTail:sourceText,diagnostic:event.diagnostic });
          sourceText='';
          correcting = event.reason !== 'transport';
          if(!correcting){partialNote='';setReasoning({text:'',streaming:false});}
          design = new NativeDesign(base, [...selectedIds], libraryItems.map(item => item.libraryItemId));
          converter = createConverter(design);
          records.length = 0; correctedNote = '';
          action = mode === 'edit' ? 'edit' : 'create';
          status(event.reason === 'transport' ? (current.en?'Connection interrupted; retrying once':'连接中断，正在重试一次')
            : event.reason === 'presentation' ? '正在调整跨区连线'
            : event.reason === 'format' ? '正在修正格式与引用' : '正在补全图表要求');
        } else if (event.type === 'repair-preview') {
          if (currentProgress !== '正在整理修正内容') status('正在整理修正内容');
          const previewAction = event.records.find(record => record.type === 'action');
          const previewEdit = previewAction?.action === 'edit';
          schedulePreview(async () => {
            const candidate = new NativeDesign(previewEdit ? base : [], previewEdit ? selectedIds : [], libraryItems.map(item => item.libraryItemId));
            for (const record of event.records) candidate.accept(recordSchema.parse(record));
            return createConverter(candidate).render();
          }, previewEdit);
        } else if (event.type === 'validation-status') {
          if (event.stage === 'presentation') converter.overview = true;
          status(event.stage === 'expression' ? event.state === 'fallback' ? '表达方案未完成，正在继续直接绘制'
            : event.state === 'ready' ? '表达方案已就绪，正在绘制' : '正在组织主体与图案表达'
            : event.stage === 'presentation' ? '正在整理分层关系的呈现方式' : '正在核对图表内容是否完整');
        }
        else if (event.type === "record") {
          const record = recordSchema.parse(event.record);
          records.push(record);
          if (record.type === "action") {
            // An edit record may correct a partial, unsaved fresh drawing. It
            // must never turn a fresh run into an edit of the previous document.
            action = mode === 'generate' ? 'create' : record.action;
            if (action !== "edit" && explicitIds.length) throw new Error("选区修改不能替换整个画布");
            if (action !== "edit" && hasLocks) throw new Error("画布含锁定图形，已阻止整图替换");
            if (record.action === "replace") {
              previewQueue.invalidate();
              design = new NativeDesign([], [], libraryItems.map(item => item.libraryItemId));
              converter = createConverter(design);
            }
          }
          design.accept(record);
          if (record.type === "note") {
            if (correcting) { correctedNote = record.text; status('修正结果已返回，正在校验与保存'); }
            else { notes.push(record.text); status(current.en ? "Reading the drawing instructions" : "已收到模型设计说明"); }
          }
          if (!correcting && (record.type === "upsert" || record.type === "remove")) {
            if (mode !== 'edit' && current.flowBuild.getSnapshot().status === 'preparing') {
              current.flowBuild.applyLive(ticket);
              status('正在逐步绘制图表');
            }
            schedulePreview();
          }
        } else if (event.type === "complete") {
          await previewQueue.settle();
          assertLive();
          completed = true;
          if (event.presentation) converter.overview = true;
          if (action === 'edit' && !design.changes.size && !design.removed.size) {await saveReply(noChange()); break;}
          status(current.en ? "Checking the drawing" : "正在排版并检查完整图表");
          outcomeStage='render';
          let rawElements = await converter.render(true);
          const style = action === 'edit' ? currentStyle : drawingStyle.style;
          const adoptAppearance = adoptStyle(action === 'edit');
          const paper = paperFor(action === 'edit');
          const styledElements = present(rawElements, action === 'edit');
          let elements: SceneElement[] = action === "edit" ? styledElements : versionReplacement(styledElements, original);
          assertLive();
          if (action === "edit") assertRepairResult(base, rawElements, repair);
          assertLive();
          deadline.dispose();
          // The local/locked boundary still applies, but there is no pending
          // canvas review: safe changes and their inverse are committed together.
          let nativeEdit;
          let partial = false;
          if (action === 'edit') {
            const plan = planEdits(original,elements,selectedIds);
            if (!plan.groups.length) {await saveReply(noChange()); break;}
            const allowed = plan.select(plan.defaults);
            if (!allowed.changes.size) throw new Error(current.en ? 'No unlocked changes inside the edit scope; the drawing was kept.' : '没有可安全修改的图元，已保留原图。');
            partial = allowed.changes.size !== plan.changes.size;
            if(deletion && (partial || deletion.ids.some(id=>allowed.elements.some(e=>e.id===id && !e.isDeleted))))
              throw Error(current.en?'Not all requested items could be safely deleted. Nothing changed.':'目标中有无法安全删除的图元，画布未改动。');
            const impact=assessDestructiveEdit({before:original,after:allowed.elements,
              survivingIds:new Set(allowed.elements.filter(e=>!e.isDeleted).map(e=>e.id)),
              authorizedIds:deletion?.kind==='remove'?deletion.ids:[]});
            if (impact.requiresConfirmation) {
              const proposal=createNativeChatProposal(original,allowed.elements,snapshot,impact.count);
              const message = current.en
                ? 'This proposal affects existing drawing objects; it requires your confirmation before it can be applied.'
                : '这项提议会影响现有图元，需要你确认后才会应用。';
              await saveReply(message,proposal);
              break;
            }
            elements = allowed.elements;
            if (partial) {
              rawElements = unstyleAppearance(elements as StyleElement[]).filter(e => !e.isDeleted);
              assertRepairResult(base,rawElements,repair);
            }
            nativeEdit = createNativeChatEdit(original,elements,projectDraftId(snapshot));
          }
          committing.current = controller;
          setIsCommitting(true);
          // Model output is complete. The local transaction must finish atomically.
          status(current.en ? "Saving the drawing" : "设计已完成，正在保存完整场景");
          outcomeStage='save';
          current.sourceRef.current = "native";
          current.diagramDocumentRef.current = undefined;
          current.visualDocumentRef.current = undefined;
          const completedAt = Date.now();
          timing.completedAt = completedAt;
          const completedTurn: Message[] = [...beforeTurn, userTurn, {
            id: runId+':assistant', role: "assistant", ...(nativeEdit?{nativeEdit}:{}), content: partial ? (current.en ? "Updated the editable items in scope; other items were kept." : "已修改范围内可编辑的图元，其他图元保持不变。") : [...notes, ...(event.warnings || [])].filter(Boolean).join("\n\n")
              || (deletion ? (current.en ? 'Deleted the requested items.' : '已删除指定图元。') : action === "edit" ? (current.en ? "Edits applied and saved" : "修改已完成并保存") : "图表已生成并保存"),
            code: JSON.stringify({ runId, ...(deletion?{source:'local-native-command'}:{}), context:generationContext,outcome:'saved',
              appearance:{style, lineStyle:action === 'edit' ? 'inherit' : drawingStyle.lineStyle},
              elementCount: elements.length,
              records: records.length <= 120 ? records : undefined,
              previousAttempts: previousAttempts.map(({ reason, diagnostic }) => ({ reason, diagnostic })),
              correctedNote, libraryCalls, presentation: event.presentation, warnings: event.warnings, diagnostics:event.diagnostics,
              omittedConnections: [...converter.omittedConnections], timing }), codeLanguage: "Excalidraw generation record",
            durationMs: completedAt - timing.requestedAt,
            libraryActivity:{calls:libraryCalls,used:usedLibraryItems(records,elements,libraryItems)},
          }];
          await current.persistProject({ sameDraftChatEdit: Boolean(nativeEdit), messages: completedTurn, nativeComposition:currentComposition(rawElements,action==='edit'?snapshot.nativeComposition:null),lastMode: "excalidraw", activeProjection: "excalidraw", excalidrawSource: "native",
            excalidrawStyle: style,
            excalidrawCorners: corners,
            ...(adoptAppearance && (style !== 'original' || corners !== 'original') ? { excalidrawOriginalBackground: originalPaper } : {}),
            expectedDraftSessionId: projectDraftSession(snapshot), expectedSceneRevision: storedSceneRevision(snapshot),
            prompt, generatedTitle: action !== "edit" ? design.title : undefined, startNewDraft: action !== 'edit',
            excalidrawData: { elements, appState: { viewBackgroundColor: paper, gridSize: originalState.gridSize, theme: originalState.theme }, files: api.getFiles() } }, true);
          clearNativePrompt(nativePromptSessionStorage(),current.projectId,runId);
          if (!live()) return;
          // Only the validated and saved scene enters the editor's undo history.
          if (previewVisible) {
            flushSync(() => {
              api.updateScene({ elements: [], captureUpdate: "EVENTUALLY" });
              api.updateScene({ elements: original, captureUpdate: "NEVER" });
            });
          }
          if (adoptAppearance) current.adoptGeneratedAppearance(style, corners, originalPaper);
          // Commit in a separate synchronous update so undo has its baseline,
          // but the browser cannot paint that baseline between the two updates.
          const commitScene = () => api.updateScene({ elements, appState: { viewModeEnabled: false, viewBackgroundColor: paper,
            ...(action !== 'edit' || deletion ? clearSelection : {}) }, captureUpdate: "IMMEDIATELY" });
          if (previewVisible) flushSync(commitScene);
          else commitScene();
          if (action !== "edit") api.scrollToContent(elements, { fitToContent: true, viewportZoomFactor: 0.85, animate: false });
          current.cancelPendingSceneSave(api.getSceneElementsIncludingDeleted());
          committedDrawing = true;
          if (!deletion) finishInstruction(current.projectId, instruction);
          current.setMessages(completedTurn);
          break;
        }
      }
      if (!completed) throw new Error("生成连接提前结束，原画布已保留");
    } catch (error) {
      previewQueue.dispose();
      if (!live() || unloading.current) return;
      // The run settled while the page is still active (failed or explicitly stopped);
      // clear session recovery marker so a later refresh does not show a phantom interruption.
      clearNativePrompt(nativePromptSessionStorage(), current.projectId, runId);
      if (previewVisible && sceneEditSignature(api.getSceneElements()) === signature) {
        api.updateScene({ elements: original, appState: { viewBackgroundColor: originalState.viewBackgroundColor,
          ...restoreSelection,
          scrollX: originalState.scrollX, scrollY: originalState.scrollY, zoom: originalState.zoom }, captureUpdate: 'NEVER' });
        current.cancelPendingSceneSave(original);
      } else if (clearedSelection && !previewVisible && sceneEditSignature(api.getSceneElements()) === signature) {
        api.updateScene({appState:restoreSelection,captureUpdate:"NEVER"});
      }
      current.diagramDocumentRef.current = originalDocument;
      current.visualDocumentRef.current = originalVisualDocument;
      current.sourceRef.current = originalSource;
      const failure = previewFailure ?? error;
      const message = controller.signal.aborted && !previewFailure ? deadline.timedOut
          ? "本次生成已超时，原画布已保留，可以重试"
          : (current.en ? "Generation stopped; the drawing was kept." : "本次生成已停止，原画布已保留")
          : nativeFailureMessage(failureContext || nativeFailure(failure)) || (failure instanceof Error ? failure.message : "生成失败");
      current.setMessages(previous => [...previous.filter(item => !item.pending), { id:runId+':assistant',role: "assistant",
        content: message, libraryActivity:{calls:libraryCalls.map(call=>call.state==='running'?{...call,state:'cancelled' as const}:call),used:[]},
        code: JSON.stringify({ runId, context:generationContext,
          outcome:controller.signal.aborted&&!previewFailure?(deadline.timedOut?'timed-out':'cancelled'):`${outcomeStage}-failed`,
          diagnostic:failureContext||nativeFailure(failure),
          sourceTail:sourceText,libraryCalls,records, previousAttempts, timing,
          notes:notes.length ? notes : [partialNote].filter(Boolean), error: message }), codeLanguage: "Excalidraw generation record" }]);
      current.setInputValue(prompt);
    } finally {
      previewQueue.dispose();
      deadline.dispose();
      if (committing.current === controller) committing.current = null;
      if (live()) {
        // Leave controlled view mode before restoring selection: Excalidraw
        // clears selected IDs in its own view-mode transition after render.
        const keepSelection = !committedDrawing && sceneEditSignature(api.getSceneElements()) === signature;
        flushSync(() => {
          setIsCommitting(false);
          current.setIsChatLoading(false);
          setReasoning(previous => ({...previous, streaming: false}));
          api.updateScene({ appState: { viewModeEnabled: false }, captureUpdate: "NEVER" });
        });
        if (keepSelection) api.updateScene({ appState: restoreSelection, captureUpdate: "NEVER" });
        current.interactionLockRef.current = false;
        current.ignoreSceneSaveRef.current = false;
        current.abortControllerRef.current = null;
        current.flowBuild.stop();
      }
    }
  }, []);

  const handleGenerateFromPrompt = useCallback((prompt: string) => run(prompt, "generate"), [run]);
  const handleSendMessage = useCallback(async () => {
    const current = latest.current;
    const prompt = current.inputValue.trim();
    if (!prompt || current.isChatLoading) return;
    const existing = current.excalidrawAPI?.getSceneElements().some((e: SceneElement) => !e.isDeleted);
    // A new draft archives the previous document. Do not send its selection or
    // scene as editable content, even if the user left everything highlighted.
    await run(prompt, existing && !requestsIndependentDraft(prompt) ? 'edit' : 'generate');
  }, [run]);
  const cancelGeneration = useCallback(() => {
    const controller = latest.current.abortControllerRef.current;
    if (controller && committing.current !== controller) controller.abort();
  }, []);
  return { handleGenerateFromPrompt, handleSendMessage, cancelGeneration, isCommitting, reasoning };
}
