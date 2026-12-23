"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DRAWING_REASONING_EFFORT } from "@/lib/shared/reasoning";

import AppShell from "@/components/AppShell";
import HomeHero from "@/components/HomeHero";
import { useTemplateProject } from '@/components/workbench/useTemplateProject';
import QuickStarts from "@/components/workbench/QuickStarts";
import { loadExampleAttachment, type ComposerExample } from '@/components/workbench/featuredExamples';
import { drawingTemplates } from '@/components/workbench/templates';
import { requestPersistentStorage } from "@/lib/local/database";
import { homeDrafts, type HomeAttachment } from "@/lib/homeDraft";
import { MAX_HOME_ATTACHMENTS } from '@/lib/attachments/inputFiles';
import { resolveAttachmentTask } from "@/lib/attachments/task";
import { executeAttachmentTask } from "@/lib/attachments/execute";
import { queueHomeImageLaunch } from '@/lib/attachments/homeImageLaunch';
import { createAttachmentRun, type AttachmentRun } from "@/lib/attachments/run";
import { useLanguage, type Locale } from "@/components/LanguageProvider";
import { createProject, type EditorMode } from "@/lib/projectApi";
import { attachmentTaskTimeoutMs } from '@/lib/attachments/taskTimeout';
import type { ImageProgress } from '@/lib/shared/imageWorkflow';
import { instructionFor, finishInstruction, carryInstruction, useInstructionStore, chooseHomeTemplateInstruction,
  restoreHomeTemplateInstruction, localizeHomeTemplateInstruction } from '@/lib/stores/instructionStore';
import './workbench-create.css';


const modeExamples: Record<Locale, Record<EditorMode, string>> = {
  "zh-CN": {
    mermaid: "描述想梳理的流程、系统或关系…",
    excalidraw: "画一张手绘图，讲讲一封邮件是怎样从发件箱到达收件人的…",
  },
  en: {
    mermaid: "Describe a workflow, system, or relationship…",
    excalidraw: "Sketch how an email travels from the outbox to the inbox…",
  },
};

export default function HomePage() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<EditorMode>("excalidraw");
  const reasoningEffort = DRAWING_REASONING_EFFORT;
  const direction = "TD" as const;
  const detailLevel = "standard" as const;
  const [creating, setCreating] = useState(false);
  const [loadingExample, setLoadingExample] = useState(false);
  const [attachmentProgress, setAttachmentProgress] = useState<ImageProgress>();
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [attachments, setAttachments] = useState<HomeAttachment[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [startError, setStartError] = useState("");
  const en = locale === 'en';
  const homeTemplateInstruction=useInstructionStore(state=>state.homeTemplate);
  const selectedInstruction=useInstructionStore(state=>state.selections.home);
  const { opening, open } = useTemplateProject(en);
  const ready = draftReady && !loadingExample && !opening;
  const draftId = useRef("");
  const draftQueue = useRef(Promise.resolve());
  const activeTask = useRef<AttachmentRun | null>(null);
  useEffect(() => () => { activeTask.current?.cancel(); activeTask.current?.dispose(); activeTask.current = null; }, []);

  useEffect(() => {
    let cancelled = false;
    void requestPersistentStorage();
    const id = sessionStorage.getItem("autoflow.homeDraft") || crypto.randomUUID();
    sessionStorage.setItem("autoflow.homeDraft", id);
    draftId.current = id;
    void homeDrafts.get(id).then(draft => {
      if (cancelled) return;
      if (draft) {
        setPrompt(draft.prompt); setMode(["mermaid","excalidraw"].includes(draft.mode) ? draft.mode : "excalidraw"); setAttachments(draft.attachments);
      }
      restoreHomeTemplateInstruction(draft?.templateInstruction, en);
      setDraftReady(true);
    }).catch(() => { if (!cancelled) { setStartError(locale === "en" ? "Draft storage unavailable." : "草稿存储不可用。"); setDraftReady(true); } });
    return () => { cancelled = true; };
    // Restore only on mount, not on language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    const draft = { id: draftId.current, prompt, mode, direction, detailLevel, attachments,
      templateInstruction: homeTemplateInstruction ? { ...homeTemplateInstruction, selected: selectedInstruction } : undefined };
    draftQueue.current = draftQueue.current.then(async () => { await homeDrafts.put(draft); })
      .catch(() => setStartError(locale === "en" ? "Could not save draft. Please retry." : "草稿保存失败，请重试。"));
  }, [attachments, detailLevel, direction, draftReady, locale, mode, prompt, homeTemplateInstruction, selectedInstruction]);

  useEffect(()=>{ if(draftReady) localizeHomeTemplateInstruction(en); },[draftReady,en]);

  const selectMode = (nextMode: EditorMode) => {
    setMode(nextMode);
  };

  const applyExample = useCallback(async (example: ComposerExample) => {
    if (example.sample && attachments.filter(item => !item.exampleSample).length >= MAX_HOME_ATTACHMENTS) {
      setStartError(en ? 'Remove an attachment to make room for the sample.' : '请先移除一个附件，再添加案例样稿。');
      return;
    }
    setStartError('');
    try {
      if (example.sample) {
        setLoadingExample(true);
        const attachment = await loadExampleAttachment(example.sample, locale);
        setAttachments(items => [...items.filter(item => !item.exampleSample), { ...attachment, exampleSample: true }]);
      } else {
        setAttachments(items => items.some(item => item.exampleSample) ? items.filter(item => !item.exampleSample) : items);
      }

      setPrompt(example.prompt[en ? 1 : 0]);
      setMode(example.mode);
      chooseHomeTemplateInstruction(example.id, example.instructionId, en);
      requestAnimationFrame(() => {
        const input = promptRef.current;
        if (!input) return;
        input.focus({ preventScroll: true });
        if (input.getBoundingClientRect().bottom <= 0) {
          input.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
        }
      });
    } catch {
      setStartError(en ? 'Could not load the sample. Please try again.' : '样稿加载失败，请重试。');
    } finally {
      setLoadingExample(false);
    }
  }, [attachments, en, locale]);

  useEffect(() => {
    if (!draftReady) return;
    const url = new URL(window.location.href);
    const item = drawingTemplates.find(template => !template.mcpOnly && template.id === url.searchParams.get('template'));
    if (!item) return;
    url.searchParams.delete('template');
    window.history.replaceState(window.history.state, '', url);
    if(item.prompt[en?1:0]?.trim()) {
      void applyExample(item);
    }
  }, [applyExample, draftReady, en]);

  const openBlank = async () => {
    if (creating || loadingExample || !draftReady) return;
    setCreating(true); setStartError("");
    try {
      await draftQueue.current;
      const project = await createProject({ lastMode: mode, direction });
      // Opening a blank canvas isn't a request to use the example's style.
      const instruction = useInstructionStore.getState().homeTemplate?.automatic
        ? undefined : instructionFor('home', mode);
      carryInstruction(project.id, instruction); finishInstruction('home', instruction);
      router.push(`/canvas/${mode}?mode=new&project=${project.id}`);
    } catch {
      setStartError(en ? 'Could not create a canvas. Check browser storage.' : '无法创建画布，请检查浏览器存储空间。');
    } finally { setCreating(false); }
  };

  const start = async () => {
    if (creating || loadingExample || !draftReady) return;
    setStartError("");
    const nextPrompt = prompt.trim();
    const instruction = instructionFor('home', mode);
    let task;
    try { task = resolveAttachmentTask(attachments, nextPrompt, mode); }
    catch (error) { setStartError((error as Error).message); return; }
    const run = createAttachmentRun(attachmentTaskTimeoutMs(task, reasoningEffort));
    activeTask.current = run;
    setCreating(true); setAttachmentProgress(undefined);
    try {
      await draftQueue.current;
      run.check();
      await homeDrafts.put({ id: draftId.current, prompt: nextPrompt, mode, direction, detailLevel, attachments,
        templateInstruction: homeTemplateInstruction ? { ...homeTemplateInstruction, selected: selectedInstruction } : undefined });
      run.check();
      let destination = task.kind === 'auto_image'
        ? await queueHomeImageLaunch({id:draftId.current,prompt:nextPrompt,mode,direction,detailLevel,attachments},run.signal,instruction)
        : await executeAttachmentTask(task, { signal: run.signal, direction, detailLevel, reasoningEffort, drawingInstruction: instruction,
        onProgress: value => { if (activeTask.current === run && !run.signal.aborted) setAttachmentProgress(value); } });
      run.check();
      await draftQueue.current;
      run.check();
      await homeDrafts.delete(draftId.current);
      run.check();
      if (destination) {
        const target = new URL(destination, window.location.origin);
        target.searchParams.delete("reasoningEffort");
        destination = `${target.pathname}${target.search}${target.hash}`;
      }
      // Do not let the consumed instruction trigger a final draft save after
      // the successful handoff has already deleted that draft.
      setDraftReady(false);
      if (task.kind === 'diagram' || task.kind === 'auto_image') finishInstruction('home', instruction);
      router.push(destination);
    } catch (error) {
      if (activeTask.current !== run) return;
      setStartError(run.signal.aborted
        ? (locale === "en" ? "Cancelled or timed out. Your draft is preserved." : "已取消或超时，草稿和附件已保留。")
        : error instanceof Error ? error.message : (locale === "en" ? "Could not open canvas." : "无法打开画布，请重试。"));
    } finally {
      run.dispose();
      if (activeTask.current === run) { activeTask.current = null; setCreating(false); setAttachmentProgress(undefined); }
    }
  };

  return <AppShell title={t('nav.workspace')}><div className="workbench-create">
    <HomeHero mode={mode} onMode={selectMode} prompt={prompt} onPrompt={setPrompt} promptRef={promptRef}
      progress={attachmentProgress}
      attachments={attachments} onAttachments={setAttachments} locale={locale} t={t} placeholder={modeExamples[locale][mode]}
      creating={creating} ready={ready} onSend={() => void start()} error={startError}
      onBlank={() => void openBlank()}
      onCancel={() => { activeTask.current?.cancel(); setStartError(locale === "en" ? "Cancelled. Draft preserved." : "已取消，草稿和附件已保留。"); }}/>
    <QuickStarts en={en} mode={mode} disabled={creating || !ready} onEdit={open} opening={opening} hasDraft={Boolean(prompt.trim())} onChoose={example => void applyExample(example)}/>
  </div></AppShell>;
}
