"use client";
import { modelFetch } from "@/lib/modelConfig";
import { generationResponseError } from '@/lib/generationResponseError';
import { getProject } from '@/lib/projectApi';
import { commitHomeMermaidImage } from '@/lib/local/attachmentImage';

import { supportsMermaidDirection, withMermaidDirection, mermaidSourceDirection } from "@/lib/mermaidDirection";
import DirectionSelector from "@/components/DirectionSelector";
import MermaidAppearanceSelector from "@/components/MermaidAppearanceSelector";
import { embedMermaidFonts } from "@/lib/mermaidFonts";
import type { FlowDirection } from "@/lib/shared/types";
import ExportMenu from "@/components/ExportMenu";
import { downloadFile, safeExportName, svgToPng } from "@/lib/export/download";
import { cloneMermaidSvg, mermaidRasterSvg } from "@/lib/export/mermaidSvg";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Code2 } from "lucide-react";
import AIAssistantPanel from "@/components/AIAssistantPanel";
import CanvasViewportControls from '@/components/editor/CanvasViewportControls';
import EditorLayout from "@/components/EditorLayout";
import { useProjectManager } from "@/lib/hooks/useProjectManager";
import { useProjectContext, awaitProjectContextWrites } from "@/lib/hooks/useProjectContext";
import { useGenerationDetail } from "@/lib/hooks/useGenerationDetail";
import { mermaidDiagramBody, mermaidTitle, withMermaidTitle } from "@/lib/mermaidMetadata";
import { useChatStore } from "@/lib/stores/chatStore";
import { fixMermaidLineBreaks, sanitizeMermaidCode } from "@/lib/mermaidUtils";
import { useInitialDrawing } from '@/lib/hooks/useInitialDrawing';
import { readDrawingPreferences } from '@/lib/drawingPreferences';
import { composeDrawingPrompt } from '@/lib/savedInstructions';
import { instructionFor, finishInstruction } from '@/lib/stores/instructionStore';
import { MermaidRenderer } from "./components/MermaidRenderer";
import { MermaidCodeModal } from "./components/MermaidCodeModal";
import { useLanguage } from "@/components/LanguageProvider";
import { createGenerationDeadline } from "@/lib/diagram/planning/generationDeadline";
import { MERMAID_APPEARANCE_KEY, parseMermaidAppearance, type MermaidAppearance } from "@/lib/mermaidAppearance";
import { useFlowBuild } from "@/lib/flowBuild/useFlowBuild";
import type { FlowTicket } from "@/lib/flowBuild/controller";
import { validateMermaidSource } from "@/lib/validateMermaidSource";
import type { PreparedMermaidRender } from '@/lib/renderMermaidDiagram';
import { consumeMermaidStream, type MermaidProgress } from '@/lib/mermaidStream';
import MermaidGenerationProgress from '@/components/MermaidGenerationProgress';
import { wantsNewDiagram } from '@/lib/diagramRequestIntent';

import { DRAWING_REASONING_EFFORT, nativeGenerationTimeoutMs } from "@/lib/shared/reasoning";

const FONT_FAMILY = "inherit";

export default function MermaidPage() {
  return (

      <Suspense fallback={<div className="grid h-screen place-items-center bg-[#f4f6f9] text-sm text-slate-500 dark:bg-[#0b1220] dark:text-slate-300">加载中...</div>}>
        <MermaidProjectBoundary />
      </Suspense>

  );
}

function MermaidProjectBoundary() {
  const params = useSearchParams();
  return <MermaidContent key={`${params.get("project") || "new"}:${params.get('draft') || ''}`} />;
}

function MermaidContent() {
  const { t, locale } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();
  const projectId = searchParams.get("project") || "";
  const reasoningEffort = DRAWING_REASONING_EFFORT;
  const flowBuild = useFlowBuild(`mermaid:${projectId}`);
  const [buildRequest, setBuildRequest] = useState<{ ticket: FlowTicket; code: string; prepared?: PreparedMermaidRender }>();

  // 共享 hooks
  const {
    project, direction, projectSaving, projectSaveError, projectLoaded,
    persistProject, renameProject,
  } = useProjectManager({ projectId, mode: "mermaid" });
  useProjectContext(project);
  const { detailLevel, changeDetailLevel } = useGenerationDetail(project, persistProject);
  useEffect(()=>{
    if (project?.id && !projectId) router.replace(`/canvas/mermaid?project=${encodeURIComponent(project.id)}`);
  },[project?.id,projectId,router]);

  // chatStore
  const messages = useChatStore((s) => s.messages);
  const inputValue = useChatStore((s) => s.inputValue);
  const setInputValue = useChatStore((s) => s.setInputValue);
  const isChatLoading = useChatStore((s) => s.isChatLoading);
  const setChatLoading = useChatStore((s) => s.setChatLoading);
  const addMessage = useChatStore((s) => s.addMessage);

  // mermaid 专属状态
  const [mermaidCode, setMermaidCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [appearance, setAppearance] = useState<MermaidAppearance>("studio");
  const [generationProgress, setGenerationProgress] = useState<MermaidProgress>();
  const [sessionReasoning, setSessionReasoning] = useState('');
  useEffect(() => { setAppearance(parseMermaidAppearance(localStorage.getItem(MERMAID_APPEARANCE_KEY))); }, []);
  const changeAppearance = (value: string) => {
    const next = parseMermaidAppearance(value);
    setAppearance(next);
    localStorage.setItem(MERMAID_APPEARANCE_KEY, next);
    void persistProject({ mermaidAppearance: next }, {strict:false});
  };
  const fitToScreenRef = useRef<(() => void) | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const restoredMessagesIdRef = useRef<string | null>(null);

  // A previous global chat draft is not a prompt for the newly opened project.
  // Run on navigation, not after loading/saving, so a new user draft is untouched.
  useEffect(() => { setInputValue(""); }, [projectId, setInputValue]);

  useEffect(() => () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    useChatStore.getState().setChatLoading(false);
  }, []);

  // Restore once per project; ordinary saves must not overwrite an active conversation.
  useEffect(() => {
    if (!project || restoredMessagesIdRef.current === project.id) return;
    restoredMessagesIdRef.current = project.id;
    useChatStore.setState({ messages: project.messages || [] });
    if (project.mermaidAppearance) setAppearance(project.mermaidAppearance);
  }, [project]);

  // 消息持久化
  useEffect(() => {
    if (!projectLoaded || !projectId || isChatLoading || restoredMessagesIdRef.current !== projectId || messages.length === 0) return;
    const timer = setTimeout(() => {
      if (!abortControllerRef.current) void persistProject({ messages }, {strict:false});
    }, 800);
    return () => clearTimeout(timer);
  }, [messages, projectLoaded, projectId, isChatLoading, persistProject]);

  // 加载已保存的 mermaid code
  useEffect(() => {
    if (project?.mermaidCode) setMermaidCode(project.mermaidCode);
  }, [project?.mermaidCode]);

  const handleGenerateFromPrompt = useCallback(async (prompt?: string) => {
    const userPrompt = prompt || inputValue.trim();
    if (!userPrompt || abortControllerRef.current) return;
    const instruction = instructionFor(projectId, 'mermaid');
    const buildTicket = flowBuild.controller.reserve();
    const startedAt = Date.now();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const deadline = createGenerationDeadline(controller, nativeGenerationTimeoutMs(reasoningEffort) + 30_000);

    setChatLoading(true);
    setSessionReasoning('');
    setGenerationProgress({ phase: 'waiting', code: '' });
    addMessage({ role: "user", content: userPrompt });
    setInputValue("");

    try {
      const contextualPrompt = composeDrawingPrompt(userPrompt, useChatStore.getState().contextSources,
        readDrawingPreferences().instructions, instruction, 50_000);
      const edit = !wantsNewDiagram(userPrompt) && Boolean(mermaidCode);
      const requestMermaid = async (payload: Record<string, unknown>) => {
        const response = await modelFetch("/api/mermaid/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        if (!response.ok) throw await generationResponseError(response);
        const streamed = await consumeMermaidStream(response, controller.signal, value => {
          if (abortControllerRef.current === controller && !controller.signal.aborted) {
            setGenerationProgress(value);
            if (value.reasoning) setSessionReasoning(value.reasoning);
          }
        });
        controller.signal.throwIfAborted();
        return sanitizeMermaidCode(fixMermaidLineBreaks(streamed.mermaid_code));
      };
      const MERMAID_VALID = ["graph ", "flowchart ", "block-beta", "sequenceDiagram", "classDiagram", "erDiagram", "mindmap", "gantt", "pie", "gitGraph", "stateDiagram", "journey"];
      const validateOrThrow = async (code: string) => {
        if (!code || !MERMAID_VALID.some(kw => mermaidDiagramBody(code).startsWith(kw))) {
          throw new Error(locale === "en" ? "The returned diagram format is invalid. Please retry." : "返回的图表格式无效，请重试。");
        }
        return validateMermaidSource(code, appearance, controller.signal);
      };
      let mermaidStr = await requestMermaid({
        prompt: contextualPrompt, operation: edit ? 'edit' : 'create',
        reasoningEffort, direction: edit ? direction : undefined, currentCode: edit ? mermaidCode : undefined,
        currentTitle: edit ? mermaidTitle(mermaidCode) : undefined,
      });
      let rendered;
      try {
        rendered = await validateOrThrow(mermaidStr);
      } catch (syntaxError) {
        if (controller.signal.aborted) throw syntaxError;
        // One automatic syntax self-repair round with the exact parser error before failing.
        const reason = syntaxError instanceof Error ? syntaxError.message.slice(0, 600) : 'Mermaid 语法解析失败';
        setGenerationProgress({ phase: 'waiting', code: mermaidStr });
        mermaidStr = await requestMermaid({
          prompt: `修复以下 Mermaid 语法错误，保留原图的全部节点、关系和含义，仅输出合法可渲染的纯 Mermaid 代码。\n报错信息：${reason}`,
          operation: 'edit',
          reasoningEffort,
          direction: mermaidSourceDirection(mermaidStr) || direction,
          currentCode: mermaidStr,
          currentTitle: mermaidTitle(mermaidStr) || (edit ? mermaidTitle(mermaidCode) : undefined),
        });
        rendered = await validateOrThrow(mermaidStr);
      }
      controller.signal.throwIfAborted();
      setGenerationProgress({ phase: 'saving', code: mermaidStr });
      await persistProject({ direction: mermaidSourceDirection(mermaidStr) || direction, lastMode: "mermaid", prompt: userPrompt, mermaidCode: mermaidStr,
        generatedTitle: mermaidTitle(mermaidStr), startNewDraft: !edit });
      // Commit the exact artifact that passed validation; no second layout or cross-project cache.
      setMermaidCode(mermaidStr);
      finishInstruction(projectId, instruction);
      flowBuild.controller.prepare(buildTicket);
      setBuildRequest({ ticket: buildTicket, code: mermaidStr,
        prepared: rendered ? { code: mermaidStr, appearance, result: rendered } : undefined });
      addMessage({ role: "assistant", content: locale === "en" ? "Mermaid diagram generated." : "Mermaid 图表已生成。",
        code: mermaidStr, codeLanguage: "Mermaid", durationMs: Date.now() - startedAt });
    } catch (error: unknown) {
      if (flowBuild.controller.current(buildTicket)) flowBuild.controller.stop();
      if (abortControllerRef.current !== controller) return;
      if (!useChatStore.getState().inputValue) setInputValue(userPrompt);
      const msg = error instanceof Error ? error.message : String(error);
      const errMsg = controller.signal.aborted
        ? deadline.timedOut
          ? (locale === "en" ? "Generation timed out. Your canvas is unchanged; you can retry." : "本次生成已超时，原画布未更改，可以重试。")
          : (locale === "en" ? "Generation cancelled. Your canvas is unchanged." : "本次生成已取消，原画布未更改。")
        : msg.includes("API_REQUEST_FAILED") ? "服务暂时繁忙，请稍后再试。"
        : msg.includes("fetch") ? "无法连接到服务，请检查网络连接后重试。"
        : `生成过程中出现问题：${msg}`;
      addMessage({ role: "assistant", content: errMsg });
    } finally {
      deadline.dispose();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setGenerationProgress(undefined);
        setChatLoading(false);
      }
    }
  }, [projectId, reasoningEffort, flowBuild.controller, inputValue, direction, mermaidCode, appearance, persistProject, addMessage, setInputValue, setChatLoading, locale]);

  useInitialDrawing({ project, mode: 'mermaid', ready: projectLoaded,
    generate: handleGenerateFromPrompt, restorePrompt: setInputValue });

  const handleSendMessage = useCallback(async () => {
    if (!inputValue.trim() || isChatLoading) return;
    await handleGenerateFromPrompt();
  }, [inputValue, isChatLoading, handleGenerateFromPrompt]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  }, [handleSendMessage]);

  const getRenderedSvgElement = () => document.querySelector(".mermaid-renderer svg") as SVGSVGElement | null;

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportSVG = async () => {
    const svg = getRenderedSvgElement();
    if (!svg) return;
    const clone = cloneMermaidSvg(svg);
    await embedMermaidFonts(clone);
    const serialized = new XMLSerializer().serializeToString(clone);
    downloadBlob(new Blob([serialized], { type: "image/svg+xml;charset=utf-8" }), `autoflow_${Date.now()}.svg`);
  };

  const handleExportPNG = async () => {
    const svg = getRenderedSvgElement();
    if (!svg) throw new Error(locale === "en" ? "No diagram to export" : "没有可导出的图表");
    const clone = mermaidRasterSvg(svg);
    await embedMermaidFonts(clone);
    downloadFile(await svgToPng(clone), `${safeExportName(project?.name || "autoflow")}.png`);
  };

  const changeDirection = async (next: FlowDirection) => {
    if (isChatLoading || projectSaving) return;
    const updated = withMermaidDirection(mermaidCode, next);
    try {
      await validateMermaidSource(updated, appearance, new AbortController().signal);
      await persistProject({direction:next,mermaidCode:updated});
      setMermaidCode(updated);
    } catch(error) { addMessage({role:"assistant",content:(error as Error).message}); }
  };
  const sourceDirection = mermaidSourceDirection(mermaidCode) || direction;

  const handleCopyCode = async () => {
    try { await navigator.clipboard.writeText(mermaidCode); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };

  return (
    <>
      <EditorLayout
        flowBuild={flowBuild.controller}
        project={project}
        projectSaving={projectSaving}
        projectSaveError={projectSaveError}
        historyDisabled={isChatLoading || !projectLoaded}
        onBeforeDraftSwitch={async()=>{
          if(abortControllerRef.current)throw new Error('正在生成图表，请完成或取消后再切换图稿');
          await awaitProjectContextWrites(projectId,new AbortController().signal);
          await persistProject({mermaidCode,messages:useChatStore.getState().messages,mermaidAppearance:appearance});
          return getProject(projectId);
        }}
          onRename={renameProject}
        onGoHome={() => router.push("/")}
        fontFamily={FONT_FAMILY}

        mode="mermaid"
        sourceAction={<button type="button" className="editor-control editor-source-button" disabled={!mermaidCode} onClick={() => setShowCodeModal(true)}
          title={t("editor.showCode")} aria-label={t("editor.showCode")}><Code2 size={18}/></button>}
        viewportControls={<CanvasViewportControls zoom={zoom} onZoomChange={setZoom} onFit={() => fitToScreenRef.current?.()}
          disabled={!mermaidCode} en={locale === 'en'}/>}
        canvasActions={<>
          <MermaidAppearanceSelector value={appearance} onChange={changeAppearance} disabled={isChatLoading || !projectLoaded}/>
          <DirectionSelector direction={sourceDirection} onChange={value => void changeDirection(value)} disabled={isChatLoading || projectSaving || !supportsMermaidDirection(mermaidCode)}/>
        </>}
        actions={<>
          <ExportMenu nativeLabel=".mmd" disabled={!mermaidCode} onNative={() => downloadFile(new Blob([withMermaidTitle(mermaidCode, project?.name || mermaidTitle(mermaidCode))], { type: "text/plain;charset=utf-8" }), `${safeExportName(project?.name || "autoflow")}.mmd`)} onSvg={handleExportSVG} onPng={handleExportPNG} />
        </>}
        assistant={
          <AIAssistantPanel
            projectId={projectId}
            mode="mermaid"
            disabled={!projectLoaded}
            homeDiagramCommit={async(code,prompt,signal)=>{
              const updated=await commitHomeMermaidImage(projectId,code,prompt,signal);
              setMermaidCode(updated.mermaidCode || '');
            }}
            reasoningEffort={reasoningEffort}
            direction={direction}
            canvasHasContent={Boolean(mermaidCode.trim())}
            detailLevel={detailLevel}
            onDetailLevelChange={changeDetailLevel}
            savedPrompt={project?.prompt}
            showImagesInChat={false}
            onCancel={() => { abortControllerRef.current?.abort(); flowBuild.controller.stop(); }}
            cancelDisabled={generationProgress?.phase === 'saving'}
            generationStatus={generationProgress && <MermaidGenerationProgress value={generationProgress} en={locale === 'en'} reasoning={sessionReasoning}/>}
            reasoning={{text: sessionReasoning, streaming: isChatLoading}}
            onSendMessage={handleSendMessage}
            onKeyDown={handleKeyDown}
            fileInputId="mermaid-file-upload-input"
            fontFamily={FONT_FAMILY}
          />
        }
      >
        {mermaidCode ? (
          <div className="flex-1 overflow-hidden">
            <MermaidRenderer code={mermaidCode} zoom={zoom} appearance={appearance} prepared={buildRequest?.prepared} onZoomChange={setZoom} onFitToScreenRef={fitToScreenRef} flowBuild={flowBuild.controller} buildRequest={buildRequest} en={locale === "en"} playbackDisabled={isChatLoading} />
          </div>
        ) : (
          <div className="flex-1 bg-white dark:bg-[#111b2e]" aria-label={t("editor.mermaidEmpty")} />
        )}

      </EditorLayout>
      <MermaidCodeModal open={showCodeModal} code={mermaidCode} copied={copied} onClose={() => setShowCodeModal(false)} onCopy={handleCopyCode} />
    </>
  );
}
